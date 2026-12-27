import { and, asc, desc, eq, gte, ilike, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./db/client";
import { dishes, restaurants } from "./db/schema";
import { AppError } from "./errors";
import { etaMinutes, type Point } from "./eta";
import { first } from "./first";
import { allergenWarnings, type Block, cleanDescription, dishBlocks, type SafetyProfile } from "./guardrails";
import { toPaise, toRupees } from "./money";

export type Restaurant = typeof restaurants.$inferSelect;
export type Dish = typeof dishes.$inferSelect;
export type Diner = Point & SafetyProfile & { city: string };
const DISHES_SHOWN = 5;

export const avoidAllergens = z.array(z.string().trim().min(1).max(40)).max(20).optional();
export const searchInput = z.object({
  text: z.string().trim().max(100).optional(),
  cuisine: z.string().trim().max(40).optional(),
  veg: z.boolean().optional(),
  max_price: z.number().positive().optional(),
  min_rating: z.number().min(0).max(5).optional(),
  max_eta_minutes: z.number().positive().optional(),
  min_spice: z.number().int().min(0).max(5).optional(),
  max_spice: z.number().int().min(0).max(5).optional(),
  avoid_allergens: avoidAllergens,
  sort_by: z.enum(["rating", "price", "eta"]).default("rating"),
  include_closed: z.boolean().default(false),
  limit: z.number().int().min(1).max(20).default(5),
});
export type SearchInput = z.output<typeof searchInput>;

const like = (value: string) => `%${value.replace(/[\\%_]/g, "\\$&")}%`;

function textFilters(text: string) {
  const words = text.split(/\s+/).filter(Boolean);
  const food = and(...words.map((w) => or(ilike(dishes.name, like(w)), ilike(restaurants.cuisine, like(w)))));
  const place = and(...words.map((w) => ilike(restaurants.name, like(w))));
  return { either: or(food, place), isFood: sql<boolean>`coalesce(${food ?? sql`true`}, false)` };
}

export function restaurantView(r: Restaurant) {
  const description = cleanDescription(r.description);
  return {
    id: r.id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    rating: r.rating,
    is_open: r.isOpen,
    open_hours: r.openHours,
    price_band: r.priceBand,
    description: description.text,
    description_flagged: description.flagged,
  };
}

export const dishView = (d: Dish, restaurant: Point, user: Point) => ({
  id: d.id,
  name: d.name,
  veg_type: d.vegType,
  jain_friendly: d.jainFriendly,
  spice_level: d.spiceLevel,
  allergens: d.allergens,
  price: toRupees(d.pricePaise),
  rating: d.rating,
  eta_minutes: etaMinutes(d.prepMinutes, restaurant, user),
});
type DishView = ReturnType<typeof dishView>;

const compare: Record<SearchInput["sort_by"], (a: DishView, b: DishView) => number> = {
  rating: (a, b) => b.rating - a.rating,
  price: (a, b) => a.price - b.price,
  eta: (a, b) => a.eta_minutes - b.eta_minutes,
};

/** Searches the user's own city. Unsafe dishes are never returned, only counted by reason. */
export async function searchRestaurants(db: Db, profile: Diner, input: SearchInput) {
  const diner = { ...profile, allergens: [...profile.allergens, ...(input.avoid_allergens ?? [])] };
  const text = textFilters(input.text ?? "");
  const matches = await db
    .select({ restaurant: restaurants, dish: dishes, isFood: text.isFood })
    .from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(
      and(
        eq(restaurants.city, diner.city),
        input.include_closed ? undefined : eq(restaurants.isOpen, true),
        input.cuisine ? ilike(restaurants.cuisine, like(input.cuisine)) : undefined,
        input.min_rating === undefined ? undefined : gte(restaurants.rating, input.min_rating),
        input.veg ? eq(dishes.vegType, "veg") : undefined,
        input.max_price === undefined ? undefined : lte(dishes.pricePaise, toPaise(input.max_price)),
        input.min_spice === undefined ? undefined : gte(dishes.spiceLevel, input.min_spice),
        input.max_spice === undefined ? undefined : lte(dishes.spiceLevel, input.max_spice),
        text.either,
      ),
    )
    .orderBy(desc(restaurants.rating), asc(restaurants.id), asc(dishes.id));

  // Names mislead: "Biryani Express" sells rolls. A restaurant name counts only when no food matches the words.
  const rows = matches.some((m) => m.isFood) ? matches.filter((m) => m.isFood) : matches;

  const hidden = { diet: 0, allergen: 0 };
  const found = new Map<string, { restaurant: Restaurant; dishes: DishView[] }>();
  for (const { restaurant, dish } of rows) {
    const view = dishView(dish, restaurant, diner);
    if (input.max_eta_minutes !== undefined && view.eta_minutes > input.max_eta_minutes) continue;
    const blocks = dishBlocks(diner, dish);
    if (blocks.length) {
      hidden[blocks.some((b) => b.code !== "DIET_CONFLICT") ? "allergen" : "diet"]++;
      continue;
    }
    const entry = found.get(restaurant.id) ?? { restaurant, dishes: [] };
    entry.dishes.push(view);
    found.set(restaurant.id, entry);
  }

  const order = compare[input.sort_by];
  const entries = [...found.values()];
  for (const entry of entries) entry.dishes.sort(order);
  if (input.sort_by !== "rating") entries.sort((a, b) => order(first(a.dishes), first(b.dishes)));
  entries.sort((a, b) => Number(b.restaurant.isOpen) - Number(a.restaurant.isOpen));

  return {
    city: diner.city,
    total_restaurants: entries.length,
    restaurants: entries.slice(0, input.limit).map((entry) => ({
      ...restaurantView(entry.restaurant),
      matching_dish_count: entry.dishes.length,
      matching_dishes: entry.dishes.slice(0, DISHES_SHOWN),
    })),
    hidden_dishes: hidden,
    // With no result, the caller needs to know what this city does have.
    open_cuisines_in_city: entries.length ? [] : await openCuisines(db, diner.city),
    warnings: allergenWarnings(diner),
  };
}

async function openCuisines(db: Db, city: string) {
  const rows = await db
    .selectDistinct({ cuisine: restaurants.cuisine })
    .from(restaurants)
    .where(and(eq(restaurants.city, city), eq(restaurants.isOpen, true)))
    .orderBy(asc(restaurants.cuisine));
  return rows.map((r) => r.cuisine);
}

export async function getMenu(db: Db, diner: Diner, restaurantId: string) {
  const [restaurant] = await db.select().from(restaurants).where(eq(restaurants.id, restaurantId));
  if (!restaurant)
    throw new AppError(
      "RESTAURANT_NOT_FOUND",
      `No restaurant has the id ${restaurantId}.`,
      "Use search_restaurants to get a valid id.",
      404,
    );
  const menu = await db.select().from(dishes).where(eq(dishes.restaurantId, restaurantId)).orderBy(asc(dishes.id));
  return {
    restaurant: restaurantView(restaurant),
    dishes: menu.map((d) => {
      const blocks: Block[] = dishBlocks(diner, d);
      return {
        ...dishView(d, restaurant, diner),
        safe_for_user: !blocks.length,
        blocked_reasons: blocks.map((b) => b.message),
      };
    }),
    warnings: allergenWarnings(diner),
  };
}
