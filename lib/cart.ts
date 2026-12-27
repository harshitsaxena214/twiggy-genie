import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { avoidAllergens } from "./catalogue";
import type { Db } from "./db/client";
import { cartItems, carts, dishes, restaurants } from "./db/schema";
import { AppError } from "./errors";
import { etaMinutes } from "./eta";
import { first } from "./first";
import { assertDishAllowed, assertRestaurantCanDeliver, dishBlocks } from "./guardrails";
import { toRupees } from "./money";
import { getProfile } from "./profile";

export const MAX_QUANTITY = 50;
export const addInput = z.object({
  dish_id: z.string().trim().max(20),
  quantity: z.number().int().min(1).max(MAX_QUANTITY).default(1),
  avoid_allergens: avoidAllergens,
});
export const updateInput = z.object({
  dish_id: z.string().trim().max(20),
  quantity: z.number().int().min(0).max(MAX_QUANTITY),
});

/** Creates the cart if needed and locks it, so parallel edits by one user run one after another. */
export async function lockCart(tx: Db, userId: string) {
  await tx.insert(carts).values({ userId }).onConflictDoNothing();
  return first(await tx.select().from(carts).where(eq(carts.userId, userId)).for("update"));
}

async function findDish(tx: Db, dishId: string) {
  const [row] = await tx
    .select({ dish: dishes, restaurant: restaurants })
    .from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(eq(dishes.id, dishId));
  if (!row)
    throw new AppError(
      "DISH_NOT_FOUND",
      `No dish has the id ${dishId}.`,
      "Get a valid dish id from search or the menu.",
      404,
    );
  return row;
}

const sameItem = (userId: string, dishId: string) => and(eq(cartItems.userId, userId), eq(cartItems.dishId, dishId));

const tooMany = () =>
  new AppError("QUANTITY_TOO_HIGH", `At most ${MAX_QUANTITY} of one dish per order.`, "Use a smaller quantity.");

export const cartRows = (db: Db, userId: string) =>
  db
    .select({ item: cartItems, dish: dishes, restaurant: restaurants })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(eq(cartItems.userId, userId))
    .orderBy(asc(dishes.id));

export async function getCart(db: Db, userId: string) {
  const profile = await getProfile(db, userId);
  const rows = await cartRows(db, userId);
  const restaurant = rows[0]?.restaurant;
  const totalPaise = rows.reduce((sum, r) => sum + r.dish.pricePaise * r.item.quantity, 0);
  return {
    restaurant: restaurant ? { id: restaurant.id, name: restaurant.name, is_open: restaurant.isOpen } : null,
    items: rows.map(({ item, dish }) => ({
      dish_id: dish.id,
      name: dish.name,
      quantity: item.quantity,
      unit_price: toRupees(dish.pricePaise),
      line_total: toRupees(dish.pricePaise * item.quantity),
      veg_type: dish.vegType,
      spice_level: dish.spiceLevel,
      allergens: dish.allergens,
      blocked_reasons: dishBlocks(profile, dish).map((b) => b.message),
    })),
    total: toRupees(totalPaise),
    // Dishes are cooked in parallel, so the slowest one sets the time.
    eta_minutes: restaurant ? etaMinutes(Math.max(...rows.map((r) => r.dish.prepMinutes)), restaurant, profile) : null,
  };
}

export async function addToCart(db: Db, userId: string, input: z.output<typeof addInput>) {
  await db.transaction(async (tx) => {
    const profile = await getProfile(tx, userId);
    const cart = await lockCart(tx, userId);
    const { dish, restaurant } = await findDish(tx, input.dish_id);
    assertRestaurantCanDeliver(profile, restaurant);
    assertDishAllowed({ ...profile, allergens: [...profile.allergens, ...(input.avoid_allergens ?? [])] }, dish);
    if (cart.restaurantId && cart.restaurantId !== restaurant.id) {
      throw new AppError(
        "DIFFERENT_RESTAURANT",
        "The cart already has items from another restaurant, and an order can only have one.",
        "Remove the current items first, or pick a dish from the same restaurant.",
        409,
      );
    }
    const saved = await tx
      .insert(cartItems)
      .values({ userId, dishId: dish.id, quantity: input.quantity })
      .onConflictDoUpdate({
        target: [cartItems.userId, cartItems.dishId],
        set: { quantity: sql`${cartItems.quantity} + ${input.quantity}` },
      })
      .returning({ quantity: cartItems.quantity });
    if (first(saved).quantity > MAX_QUANTITY) throw tooMany();
    await tx.update(carts).set({ restaurantId: restaurant.id, updatedAt: new Date() }).where(eq(carts.userId, userId));
  });
  return getCart(db, userId);
}

/** Sets an exact quantity. Zero removes the item, and that always works, even if the restaurant has closed. */
export async function updateCartItem(db: Db, userId: string, input: z.output<typeof updateInput>) {
  await db.transaction(async (tx) => {
    const profile = await getProfile(tx, userId);
    await lockCart(tx, userId);
    if (input.quantity > 0) {
      const { dish, restaurant } = await findDish(tx, input.dish_id);
      assertRestaurantCanDeliver(profile, restaurant);
      assertDishAllowed(profile, dish);
    }
    const changed =
      input.quantity === 0
        ? await tx.delete(cartItems).where(sameItem(userId, input.dish_id)).returning()
        : await tx
            .update(cartItems)
            .set({ quantity: input.quantity })
            .where(sameItem(userId, input.dish_id))
            .returning();
    if (!changed.length)
      throw new AppError("NOT_IN_CART", `${input.dish_id} is not in the cart.`, "View the cart to see its items.", 404);
    const [left] = await tx
      .select({ dishId: cartItems.dishId })
      .from(cartItems)
      .where(eq(cartItems.userId, userId))
      .limit(1);
    await tx
      .update(carts)
      .set({ updatedAt: new Date(), ...(left ? {} : { restaurantId: null }) })
      .where(eq(carts.userId, userId));
  });
  return getCart(db, userId);
}
