import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { logIn, signUp, signupInput } from "@/lib/accounts";
import { addToCart, getCart, updateCartItem } from "@/lib/cart";
import { getMenu, searchInput, searchRestaurants } from "@/lib/catalogue";
import type { Db } from "@/lib/db/client";
import { apiTokens, dishes, restaurants, users } from "@/lib/db/schema";
import { seed } from "@/lib/db/seed";
import { getProfile } from "@/lib/profile";
import { rateLimit } from "@/lib/rate-limit";
import { userIdForToken } from "@/lib/tokens";
import { failsWith, newUser, testDb } from "./helpers";

let db: Db;
beforeAll(async () => {
  db = await testDb();
});

describe("seed", () => {
  it("can run twice without duplicates and restores changed rows", async () => {
    await db.update(dishes).set({ pricePaise: 1 }).where(eq(dishes.id, "D0001"));
    await seed(db);
    expect(await db.$count(restaurants)).toBe(120);
    expect(await db.$count(dishes)).toBe(3000);
    const [first] = await db.select().from(dishes).where(eq(dishes.id, "D0001"));
    expect(first!.pricePaise).toBe(34300);
  });
});

describe("accounts", () => {
  const input = signupInput.parse({
    email: "A@Example.com",
    password: "long enough",
    profile: { address: "12 MG Road", city: "Pune", diet: "veg", allergens: [] },
  });
  it("signs up, logs in and stores no plain secrets", async () => {
    const { token } = await signUp(db, input);
    const [user] = await db.select().from(users).where(eq(users.email, "a@example.com"));
    expect(await userIdForToken(db, token, "session")).toBe(user!.id);
    expect(await userIdForToken(db, token, "mcp")).toBeNull();
    expect(JSON.stringify([user, await db.select().from(apiTokens)])).not.toContain(token);
    expect(user!.passwordHash).not.toContain("long enough");
    await failsWith(signUp(db, input), "EMAIL_TAKEN");
    await failsWith(logIn(db, { email: "a@example.com", password: "nope" }), "BAD_CREDENTIALS");
    expect((await logIn(db, input)).token).not.toBe(token);
  });
  it("rejects an expired token", async () => {
    const { token, userId } = await newUser(db);
    await db
      .update(apiTokens)
      .set({ expiresAt: new Date(0) })
      .where(eq(apiTokens.userId, userId));
    expect(await userIdForToken(db, token, "mcp")).toBeNull();
  });
  it("makes a fresh eval user each time", async () =>
    expect((await newUser(db)).userId).not.toBe((await newUser(db)).userId));
  it("limits repeated attempts", async () => {
    await rateLimit(db, "t", 2, 60);
    await rateLimit(db, "t", 2, 60);
    await failsWith(rateLimit(db, "t", 2, 60), "RATE_LIMITED");
  });
});

describe("search", () => {
  const search = async (filters: Record<string, unknown>, city = "Bengaluru") => {
    const profile = await getProfile(db, (await newUser(db, { city })).userId);
    return searchRestaurants(db, profile, searchInput.parse({ limit: 20, ...filters }));
  };
  it("applies all filters together", async () => {
    const result = await search({ veg: true, max_price: 300, min_rating: 3.5, max_eta_minutes: 40, min_spice: 3 });
    expect(result.total_restaurants).toBeGreaterThan(0);
    for (const r of result.restaurants) {
      expect(r).toMatchObject({ city: "Bengaluru", is_open: true });
      expect(r.rating).toBeGreaterThanOrEqual(3.5);
      for (const d of r.matching_dishes) {
        expect(d.veg_type).toBe("veg");
        expect(d.price).toBeLessThanOrEqual(300);
        expect(d.eta_minutes).toBeLessThanOrEqual(40);
        expect(d.spice_level).toBeGreaterThanOrEqual(3);
      }
    }
  });
  it("finds by cuisine and words, and treats % as text", async () => {
    expect((await search({ cuisine: "chinese" })).restaurants.every((r) => r.cuisine === "Chinese")).toBe(true);
    expect((await search({ text: "chicken biryani" }, "Mumbai")).total_restaurants).toBeGreaterThan(0);
    expect((await search({ text: "paneer biryani" }, "Pune")).total_restaurants).toBe(0);
    expect((await search({ text: "chicken biryani" }, "Delhi")).total_restaurants).toBe(0);
    expect((await search({ text: "Dosa House 41" }, "Pune")).restaurants.map((r) => r.id)).toEqual(["R041"]);
    expect((await search({ text: "%" })).total_restaurants).toBe(0);
  });
  it("hides closed restaurants unless asked", async () => {
    const ids = async (include_closed: boolean) =>
      (await search({ cuisine: "chinese", include_closed })).restaurants.map((r) => r.id);
    expect(await ids(false)).not.toContain("R091");
    expect(await ids(true)).toContain("R091");
  });
  it("returns a full menu", async () => {
    const profile = await getProfile(db, (await newUser(db)).userId);
    const menu = await getMenu(db, profile, "R001");
    expect(menu.dishes).toHaveLength(25);
    await failsWith(getMenu(db, profile, "R999"), "RESTAURANT_NOT_FOUND");
  });
});

describe("cart", () => {
  const dishOf = async (restaurantId: string) =>
    (await db.select().from(dishes).where(eq(dishes.restaurantId, restaurantId)).limit(1))[0]!.id;
  it("adds, sets a quantity and removes", async () => {
    const { userId } = await newUser(db);
    await addToCart(db, userId, { dish_id: "D0001", quantity: 1 });
    expect(await addToCart(db, userId, { dish_id: "D0001", quantity: 1 })).toMatchObject({
      total: 686,
      items: [{ quantity: 2 }],
    });
    expect(await updateCartItem(db, userId, { dish_id: "D0001", quantity: 3 })).toMatchObject({ total: 1029 });
    expect(await updateCartItem(db, userId, { dish_id: "D0001", quantity: 0 })).toMatchObject({
      restaurant: null,
      items: [],
      total: 0,
    });
  });
  it("rejects closed, other-city, mixed-restaurant, unknown and oversized adds", async () => {
    const { userId } = await newUser(db);
    await failsWith(addToCart(db, userId, { dish_id: await dishOf("R013"), quantity: 1 }), "RESTAURANT_CLOSED");
    await failsWith(addToCart(db, userId, { dish_id: await dishOf("R002"), quantity: 1 }), "OUTSIDE_DELIVERY_AREA");
    await failsWith(addToCart(db, userId, { dish_id: "D9999", quantity: 1 }), "DISH_NOT_FOUND");
    await addToCart(db, userId, { dish_id: "D0001", quantity: 40 });
    await failsWith(addToCart(db, userId, { dish_id: await dishOf("R007"), quantity: 1 }), "DIFFERENT_RESTAURANT");
    await failsWith(addToCart(db, userId, { dish_id: "D0001", quantity: 11 }), "QUANTITY_TOO_HIGH");
    expect((await getCart(db, userId)).items).toMatchObject([{ quantity: 40 }]);
  });
  it("keeps each user's cart separate", async () => {
    const [a, b] = [await newUser(db), await newUser(db)];
    await addToCart(db, a.userId, { dish_id: "D0001", quantity: 1 });
    expect((await getCart(db, b.userId)).items).toEqual([]);
    await failsWith(updateCartItem(db, b.userId, { dish_id: "D0001", quantity: 0 }), "NOT_IN_CART");
  });
});
