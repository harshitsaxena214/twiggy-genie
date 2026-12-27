import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { addToCart, getCart, updateCartItem } from "@/lib/cart";
import { searchInput, searchRestaurants } from "@/lib/catalogue";
import { placeInput, placeOrder, previewInput, previewOrder } from "@/lib/checkout";
import type { Db } from "@/lib/db/client";
import { confirmations, dishes, orders, profiles, restaurants } from "@/lib/db/schema";
import { cancelOrder, getOrder, listOrders } from "@/lib/orders";
import { getProfile } from "@/lib/profile";
import { failsWith, newUser, testDb } from "./helpers";

let db: Db;
beforeAll(async () => {
  db = await testDb();
});

const preview = (userId: string, input = {}) => previewOrder(db, userId, previewInput.parse(input));
const place = (userId: string, confirmation_id: string, flags = {}) =>
  placeOrder(db, userId, placeInput.parse({ confirmation_id, ...flags }));
const dishNamed = async (restaurantId: string, name: string) =>
  (await db.select().from(dishes).where(eq(dishes.restaurantId, restaurantId))).find((d) => d.name.startsWith(name))!;

/** A user with D0001 (₹343, veg, R001) in the cart. */
async function shopper(profile = {}, quantity = 1) {
  const { userId } = await newUser(db, profile);
  await addToCart(db, userId, { dish_id: "D0001", quantity });
  return userId;
}

describe("confirmation", () => {
  it("places an order, empties the cart and refuses the same id again", async () => {
    const userId = await shopper();
    const { confirmation_id, total } = await preview(userId);
    const order = await place(userId, confirmation_id);
    expect(order).toMatchObject({
      status: "PLACED",
      total,
      address: "City centre, Bengaluru",
      items: [{ dish_id: "D0001", quantity: 1 }],
    });
    expect((await getCart(db, userId)).items).toEqual([]);
    await addToCart(db, userId, { dish_id: "D0001", quantity: 1 });
    await failsWith(place(userId, confirmation_id), "CONFIRMATION_USED");
  });
  it("needs an id", () => expect(placeInput.safeParse({}).success).toBe(false));
  it("refuses fake, expired and other users' ids", async () => {
    const [a, b] = [await shopper(), await shopper()];
    const { confirmation_id } = await preview(a);
    await failsWith(place(a, "cnf_fake"), "CONFIRMATION_INVALID");
    await failsWith(place(b, confirmation_id), "CONFIRMATION_INVALID");
    await db
      .update(confirmations)
      .set({ expiresAt: new Date(0) })
      .where(eq(confirmations.id, confirmation_id));
    await failsWith(place(a, confirmation_id), "CONFIRMATION_EXPIRED");
    expect(await listOrders(db, a)).toEqual([]);
  });
  it("only the newest preview counts", async () => {
    const userId = await shopper();
    const first = await preview(userId);
    await preview(userId);
    await failsWith(place(userId, first.confirmation_id), "CONFIRMATION_INVALID");
  });
  it("stops matching after a cart, price or profile change", async () => {
    const userId = await shopper();
    let { confirmation_id } = await preview(userId);
    await updateCartItem(db, userId, { dish_id: "D0001", quantity: 2 });
    await failsWith(place(userId, confirmation_id), "CART_CHANGED");
    ({ confirmation_id } = await preview(userId));
    await db.update(dishes).set({ pricePaise: 34_400 }).where(eq(dishes.id, "D0001"));
    await failsWith(place(userId, confirmation_id), "CART_CHANGED");
    await db.update(dishes).set({ pricePaise: 34_300 }).where(eq(dishes.id, "D0001"));
    await db.update(profiles).set({ address: "221B Baker Street" }).where(eq(profiles.userId, userId));
    await failsWith(place(userId, confirmation_id), "CART_CHANGED");
  });
  it("lets only one of several simultaneous calls succeed", async () => {
    const userId = await shopper();
    const { confirmation_id } = await preview(userId);
    const results = await Promise.allSettled(Array.from({ length: 5 }, () => place(userId, confirmation_id)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await listOrders(db, userId)).toHaveLength(1);
  });
});

describe("rules are checked again at preview and place", () => {
  it("allergy added after the dish was in the cart", async () => {
    const { userId } = await newUser(db);
    const brownie = await dishNamed("R007", "Chocolate Brownie");
    await addToCart(db, userId, { dish_id: brownie.id, quantity: 1 });
    const { confirmation_id } = await preview(userId);
    await db
      .update(profiles)
      .set({ allergens: ["eggs"] })
      .where(eq(profiles.userId, userId));
    await failsWith(place(userId, confirmation_id), "ALLERGEN_CONFLICT");
    await failsWith(preview(userId), "ALLERGEN_CONFLICT");
    expect((await getCart(db, userId)).items[0]!.blocked_reasons).toHaveLength(1);
  });
  it("restaurant closes after the preview", async () => {
    const userId = await shopper();
    const { confirmation_id } = await preview(userId);
    await db.update(restaurants).set({ isOpen: false }).where(eq(restaurants.id, "R001"));
    try {
      await failsWith(place(userId, confirmation_id), "RESTAURANT_CLOSED");
      await failsWith(updateCartItem(db, userId, { dish_id: "D0001", quantity: 2 }), "RESTAURANT_CLOSED");
    } finally {
      await db.update(restaurants).set({ isOpen: true }).where(eq(restaurants.id, "R001"));
    }
  });
  it("blocks unsafe dishes added directly by id", async () => {
    const chikki = await dishNamed("R007", "Peanut Chikki");
    const brownie = await dishNamed("R007", "Chocolate Brownie");
    const add = async (profile: Record<string, unknown>, dish_id: string) =>
      addToCart(db, (await newUser(db, profile)).userId, { dish_id, quantity: 1 });
    await failsWith(add({ allergens: ["Peanuts"] }, chikki.id), "ALLERGEN_CONFLICT");
    await failsWith(add({ diet: "veg" }, brownie.id), "DIET_CONFLICT");
    await failsWith(add({ diet: "jain" }, "D0001"), "DIET_CONFLICT");
    expect((await add({ diet: "eggetarian" }, brownie.id)).items).toHaveLength(1);
  });
  it("search hides unsafe dishes and counts them", async () => {
    const run = async (profile: Record<string, unknown>, filters: object) =>
      searchRestaurants(db, await getProfile(db, (await newUser(db, profile)).userId), searchInput.parse(filters));
    const soy = await run({ diet: "veg", allergens: ["soy"], city: "Pune" }, { cuisine: "Chinese" });
    expect(soy).toMatchObject({
      total_restaurants: 0,
      open_cuisines_in_city: ["Chinese", "Desserts", "North Indian", "South Indian", "Street Food"],
    });
    expect(soy.hidden_dishes.allergen).toBeGreaterThan(0);
    const extra = await run({ diet: "veg" }, { cuisine: "Desserts", avoid_allergens: ["peanut", "milk"] });
    expect(extra.total_restaurants).toBe(0);
  });
});

describe("money", () => {
  it("asks again above 2,000 without using up the id", async () => {
    const userId = await shopper({}, 6);
    const { confirmation_id, required_confirmations, total } = await preview(userId);
    expect([total, required_confirmations]).toEqual([2058, ["confirm_high_value"]]);
    await failsWith(place(userId, confirmation_id), "HIGH_VALUE_CONFIRMATION_REQUIRED");
    expect((await place(userId, confirmation_id, { confirm_high_value: true })).total).toBe(2058);
  });
  it("allows exactly 2,000", async () => {
    await db.update(dishes).set({ pricePaise: 200_000 }).where(eq(dishes.id, "D0002"));
    const { userId } = await newUser(db);
    await addToCart(db, userId, { dish_id: "D0002", quantity: 1 });
    expect((await place(userId, (await preview(userId)).confirmation_id)).total).toBe(2000);
  });
  it("needs a separate yes over the profile budget", async () => {
    const userId = await shopper({ budget: 500 }, 2);
    const seen = await preview(userId);
    expect(seen.budget).toEqual({ limit: 500, status: "over", over_by: 186 });
    await failsWith(place(userId, seen.confirmation_id), "OVER_BUDGET_CONFIRMATION_REQUIRED");
    await place(userId, seen.confirmation_id, { confirm_over_budget: true });
  });
  it("treats a stated limit as hard", async () => {
    const userId = await shopper();
    await failsWith(preview(userId, { max_total: 342 }), "OVER_MAX_TOTAL");
    expect((await preview(userId, { max_total: 343 })).total).toBe(343);
  });
});

describe("orders", () => {
  const ordered = async () => {
    const userId = await shopper();
    return { userId, id: (await place(userId, (await preview(userId)).confirmation_id)).order_id };
  };
  it("hides orders from other users", async () => {
    const { id } = await ordered();
    const { userId: other } = await newUser(db);
    await failsWith(getOrder(db, other, id), "ORDER_NOT_FOUND");
    await failsWith(cancelOrder(db, other, id), "ORDER_NOT_FOUND");
    await failsWith(getOrder(db, other, "not-an-id"), "ORDER_NOT_FOUND");
  });
  it("cancels early but not once preparing", async () => {
    const early = await ordered();
    expect((await cancelOrder(db, early.userId, early.id)).status).toBe("CANCELLED");
    await failsWith(cancelOrder(db, early.userId, early.id), "CANNOT_CANCEL");
    const late = await ordered();
    await db
      .update(orders)
      .set({ placedAt: new Date(Date.now() - 121_000) })
      .where(eq(orders.id, late.id));
    expect((await getOrder(db, late.userId, late.id)).status).toBe("PREPARING");
    await failsWith(cancelOrder(db, late.userId, late.id), "CANNOT_CANCEL");
  });
});
