import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { cartRows, lockCart } from "./cart";
import { avoidAllergens } from "./catalogue";
import type { Db } from "./db/client";
import { cartItems, carts, confirmations, orderItems, orders } from "./db/schema";
import { AppError } from "./errors";
import { etaMinutes } from "./eta";
import { first } from "./first";
import {
  allergenWarnings,
  assertDishAllowed,
  assertRestaurantCanDeliver,
  HIGH_VALUE_PAISE,
  isHighValue,
  overBudgetBy,
  requiredConfirmations,
} from "./guardrails";
import { toPaise, toRupees } from "./money";
import { getOrder } from "./orders";
import { getProfile, type Profile } from "./profile";

export const CONFIRMATION_MINUTES = 10;

export const previewInput = z.object({ max_total: z.number().positive().optional(), avoid_allergens: avoidAllergens });
export const placeInput = z.object({
  confirmation_id: z.string().min(1).max(100),
  confirm_high_value: z.boolean().default(false),
  confirm_over_budget: z.boolean().default(false),
});

/** Reads the cart and runs every safety rule on it. Both preview and place go through here. */
async function checkedCart(tx: Db, userId: string, avoid: string[] = []) {
  const profile = await getProfile(tx, userId);
  const rows = await cartRows(tx, userId);
  const restaurant = rows[0]?.restaurant;
  if (!restaurant) throw new AppError("CART_EMPTY", "The cart is empty.", "Add a dish with add_to_cart first.", 409);
  assertRestaurantCanDeliver(profile, restaurant);
  const diner = { diet: profile.diet, allergens: [...profile.allergens, ...avoid] };
  for (const { dish } of rows) assertDishAllowed(diner, dish);
  return {
    profile,
    rows,
    restaurant,
    totalPaise: rows.reduce((sum, r) => sum + r.dish.pricePaise * r.item.quantity, 0),
    etaMinutes: etaMinutes(Math.max(...rows.map((r) => r.dish.prepMinutes)), restaurant, profile),
  };
}
type CheckedCart = Awaited<ReturnType<typeof checkedCart>>;

/** Fingerprint of everything the user agreed to. If any of it changes, the confirmation stops matching. */
function cartHash({ profile, rows, restaurant }: CheckedCart): string {
  const agreed = [
    restaurant.id,
    rows.map((r) => [r.dish.id, r.item.quantity, r.dish.pricePaise]),
    [
      profile.address,
      profile.city,
      profile.lat,
      profile.lng,
      profile.diet,
      [...profile.allergens].sort(),
      profile.budgetPaise,
    ],
  ];
  return createHash("sha256").update(JSON.stringify(agreed)).digest("hex");
}

const FOOD_LABELS = { veg: "Vegetarian", egg: "Contains egg", nonveg: "Non-vegetarian" };

const receipt = (profile: Profile, rows: CheckedCart["rows"]) =>
  rows.map(({ item, dish }) => ({
    dish_id: dish.id,
    name: dish.name,
    quantity: item.quantity,
    unit_price: toRupees(dish.pricePaise),
    line_total: toRupees(dish.pricePaise * item.quantity),
    safety: {
      diet: `${FOOD_LABELS[dish.vegType]}${dish.jainFriendly ? ", Jain-friendly" : ""}`,
      listed_allergens: dish.allergens,
      allergen_check: profile.allergens.length
        ? `No conflict with: ${profile.allergens.join(", ")}`
        : "No allergies on your profile",
    },
  }));

export async function previewOrder(db: Db, userId: string, input: z.output<typeof previewInput>) {
  return db.transaction(async (tx) => {
    await lockCart(tx, userId);
    const cart = await checkedCart(tx, userId, input.avoid_allergens);
    const { profile, totalPaise } = cart;
    if (input.max_total !== undefined && totalPaise > toPaise(input.max_total)) {
      throw new AppError(
        "OVER_MAX_TOTAL",
        `The total is ₹${toRupees(totalPaise)}, above the ₹${input.max_total} limit for this order.`,
        "Lower a quantity or pick a cheaper dish. Raise the limit only if the user says so.",
        409,
      );
    }
    // Only the newest preview can be used.
    await tx.delete(confirmations).where(and(eq(confirmations.userId, userId), isNull(confirmations.usedAt)));
    const id = `cnf_${randomBytes(18).toString("base64url")}`;
    const expiresAt = new Date(Date.now() + CONFIRMATION_MINUTES * 60_000);
    await tx.insert(confirmations).values({ id, userId, cartHash: cartHash(cart), totalPaise, expiresAt });
    const over = overBudgetBy(totalPaise, profile.budgetPaise);
    return {
      confirmation_id: id,
      expires_at: expiresAt.toISOString(),
      restaurant: { id: cart.restaurant.id, name: cart.restaurant.name },
      delivery_address: profile.address,
      items: receipt(profile, cart.rows),
      charges: { items: toRupees(totalPaise), delivery_fee: 0, taxes: 0 },
      total: toRupees(totalPaise),
      eta_minutes: cart.etaMinutes,
      budget: {
        limit: profile.budgetPaise === null ? null : toRupees(profile.budgetPaise),
        status: profile.budgetPaise === null ? ("not_set" as const) : over ? ("over" as const) : ("within" as const),
        over_by: toRupees(over),
      },
      required_confirmations: requiredConfirmations(totalPaise, profile.budgetPaise),
      warnings: [
        ...(isHighValue(totalPaise)
          ? [
              `The total is above ₹${toRupees(HIGH_VALUE_PAISE)}. Ask the user a second time, then send confirm_high_value: true.`,
            ]
          : []),
        ...(over
          ? ["The total is over the user's budget. Tell them, and send confirm_over_budget: true only if they agree."]
          : []),
        ...allergenWarnings(profile),
      ],
    };
  });
}

export async function placeOrder(db: Db, userId: string, input: z.output<typeof placeInput>) {
  const orderId = await db.transaction(async (tx) => {
    // The lock makes two simultaneous calls by one user run one after the other.
    await lockCart(tx, userId);
    const mine = and(eq(confirmations.id, input.confirmation_id), eq(confirmations.userId, userId));
    const [confirmation] = await tx.select().from(confirmations).where(mine);
    if (!confirmation)
      throw new AppError(
        "CONFIRMATION_INVALID",
        "That confirmation id is not valid.",
        "Call preview_order, show it to the user, and use the new id after they agree.",
        409,
      );
    if (confirmation.usedAt)
      throw new AppError(
        "CONFIRMATION_USED",
        "That confirmation id was already used for an order.",
        "Do not order again. Use track_order to see the existing order.",
        409,
      );
    if (confirmation.expiresAt <= new Date())
      throw new AppError(
        "CONFIRMATION_EXPIRED",
        "That confirmation id has expired.",
        "Call preview_order again and ask the user to confirm.",
        409,
      );

    const cart = await checkedCart(tx, userId);
    if (cartHash(cart) !== confirmation.cartHash || cart.totalPaise !== confirmation.totalPaise) {
      throw new AppError(
        "CART_CHANGED",
        "The cart, prices or profile changed after the preview.",
        "Call preview_order again and show the user the new total.",
        409,
      );
    }
    if (isHighValue(cart.totalPaise) && !input.confirm_high_value) {
      throw new AppError(
        "HIGH_VALUE_CONFIRMATION_REQUIRED",
        `The total is ₹${toRupees(cart.totalPaise)}, above ₹${toRupees(HIGH_VALUE_PAISE)}.`,
        "Ask the user again. Only if they agree, repeat with confirm_high_value: true.",
        409,
      );
    }
    const over = overBudgetBy(cart.totalPaise, cart.profile.budgetPaise);
    if (over && !input.confirm_over_budget) {
      throw new AppError(
        "OVER_BUDGET_CONFIRMATION_REQUIRED",
        `The total is ₹${toRupees(cart.totalPaise)}, ₹${toRupees(over)} over the user's budget.`,
        "Tell the user. Only if they agree, repeat with confirm_over_budget: true.",
        409,
      );
    }

    const used = await tx
      .update(confirmations)
      .set({ usedAt: new Date() })
      .where(and(mine, isNull(confirmations.usedAt)))
      .returning({ id: confirmations.id });
    if (!used.length)
      throw new AppError(
        "CONFIRMATION_USED",
        "That confirmation id was already used for an order.",
        "Use track_order to see the existing order.",
        409,
      );
    const saved = await tx
      .insert(orders)
      .values({
        userId,
        restaurantId: cart.restaurant.id,
        confirmationId: confirmation.id,
        address: cart.profile.address,
        totalPaise: cart.totalPaise,
        etaMinutes: cart.etaMinutes,
        placedAt: new Date(),
      })
      .returning({ id: orders.id });
    const { id } = first(saved);
    await tx.insert(orderItems).values(
      cart.rows.map(({ item, dish }) => ({
        orderId: id,
        dishId: dish.id,
        name: dish.name,
        quantity: item.quantity,
        pricePaise: dish.pricePaise,
      })),
    );
    await tx.delete(cartItems).where(eq(cartItems.userId, userId));
    await tx.update(carts).set({ restaurantId: null, updatedAt: new Date() }).where(eq(carts.userId, userId));
    return id;
  });
  return getOrder(db, userId, orderId);
}
