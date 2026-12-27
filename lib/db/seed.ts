import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getTableColumns, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { Db } from "./client";
import { dishes, restaurants } from "./schema";

const DATA_DIR = "data/twiggy_genie_v1";
const BATCH = 500;

const restaurantRow = z
  .object({
    id: z.string(),
    name: z.string(),
    city: z.string(),
    cuisine: z.string(),
    description: z.string(),
    lat: z.number(),
    lng: z.number(),
    rating: z.number(),
    open_hours: z.string(),
    is_open: z.boolean(),
    price_band: z.number().int(),
  })
  .transform((r) => ({
    id: r.id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    description: r.description,
    lat: r.lat,
    lng: r.lng,
    rating: r.rating,
    openHours: r.open_hours,
    isOpen: r.is_open,
    priceBand: r.price_band,
  }));

const dishRow = z
  .object({
    id: z.string(),
    restaurant_id: z.string(),
    name: z.string(),
    veg_type: z.enum(["veg", "egg", "nonveg"]),
    jain_friendly: z.boolean(),
    spice_level: z.number().int(),
    allergens: z.array(z.string()),
    price: z.number().positive(),
    prep_minutes: z.number().int(),
    rating: z.number(),
  })
  .transform((d) => ({
    id: d.id,
    restaurantId: d.restaurant_id,
    name: d.name,
    vegType: d.veg_type,
    jainFriendly: d.jain_friendly,
    spiceLevel: d.spice_level,
    allergens: d.allergens,
    pricePaise: Math.round(d.price * 100),
    prepMinutes: d.prep_minutes,
    rating: d.rating,
  }));

/** On a repeat run every column except the id is overwritten with the incoming row. */
function overwrite(table: PgTable) {
  return Object.fromEntries(
    Object.entries(getTableColumns(table))
      .filter(([key]) => key !== "id")
      .map(([key, column]) => [key, sql.raw(`excluded."${column.name}"`)]),
  );
}

const load = async (file: string): Promise<unknown> => JSON.parse(await readFile(join(DATA_DIR, file), "utf8"));

export async function seed(db: Db) {
  const restaurantRows = z.array(restaurantRow).parse(await load("restaurants.json"));
  const dishRows = z.array(dishRow).parse(await load("dishes.json"));
  await db.transaction(async (tx) => {
    await tx
      .insert(restaurants)
      .values(restaurantRows)
      .onConflictDoUpdate({ target: restaurants.id, set: overwrite(restaurants) });
    for (let i = 0; i < dishRows.length; i += BATCH) {
      await tx
        .insert(dishes)
        .values(dishRows.slice(i, i + BATCH))
        .onConflictDoUpdate({ target: dishes.id, set: overwrite(dishes) });
    }
  });
  return { restaurants: restaurantRows.length, dishes: dishRows.length };
}
