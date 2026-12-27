import { avg, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./db/client";
import { profiles, restaurants } from "./db/schema";
import { AppError } from "./errors";
import { distanceKm, type Point } from "./eta";
import { first } from "./first";
import { toPaise, toRupees } from "./money";
import { CITIES } from "./options";

const CITY_ALIASES: Record<string, string> = {
  bangalore: "bengaluru",
  bombay: "mumbai",
  "new delhi": "delhi",
  madras: "chennai",
};
const MAX_KM_FROM_CENTRE = 40;

const city = z.string().transform((value, ctx) => {
  const key = value.trim().toLowerCase();
  const found = CITIES.find((c) => c.toLowerCase() === (CITY_ALIASES[key] ?? key));
  if (found) return found;
  ctx.addIssue({ code: "custom", message: `city must be one of ${CITIES.join(", ")}` });
  return z.NEVER;
});
const diet = z.preprocess(
  (value) =>
    typeof value === "string"
      ? value
          .trim()
          .toLowerCase()
          .replace(/[\s_-]/g, "")
      : value,
  z.enum(["veg", "jain", "eggetarian", "nonveg"]),
);
const allergens = z
  .array(z.string().trim().toLowerCase().min(1).max(40))
  .max(30)
  .transform((list) => [...new Set(list)]);
const budget = z.number().positive().max(100_000).nullish();

export const evalProfileInput = z.object({ diet, allergens: allergens.default([]), city, budget });
export const profileInput = z.object({
  address: z.string().trim().min(5).max(300),
  city,
  diet,
  allergens,
  budget,
  location: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional(),
});
export type ProfileInput = z.output<typeof profileInput>;
export type Profile = typeof profiles.$inferSelect;

async function cityCentre(db: Db, name: string): Promise<Point> {
  const [row] = await db
    .select({ lat: avg(restaurants.lat), lng: avg(restaurants.lng) })
    .from(restaurants)
    .where(eq(restaurants.city, name));
  if (row?.lat == null || row.lng == null)
    throw new AppError("CITY_NOT_SERVED", `No restaurants in ${name}.`, "Choose another city.");
  return { lat: Number(row.lat), lng: Number(row.lng) };
}

export async function saveProfile(db: Db, userId: string, input: ProfileInput): Promise<Profile> {
  const centre = await cityCentre(db, input.city);
  const point = input.location ?? centre;
  if (distanceKm(centre, point) > MAX_KM_FROM_CENTRE) {
    throw new AppError(
      "LOCATION_OUTSIDE_CITY",
      `That location is not in ${input.city}.`,
      "Correct the city or the location.",
    );
  }
  const values = {
    address: input.address,
    city: input.city,
    ...point,
    diet: input.diet,
    allergens: input.allergens,
    budgetPaise: input.budget == null ? null : toPaise(input.budget),
    updatedAt: new Date(),
  };
  const saved = await db
    .insert(profiles)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: profiles.userId, set: values })
    .returning();
  return first(saved);
}

export async function getProfile(db: Db, userId: string): Promise<Profile> {
  const [row] = await db.select().from(profiles).where(eq(profiles.userId, userId));
  if (!row) throw new AppError("PROFILE_MISSING", "This user has no profile yet.", "Save a profile first.", 409);
  return row;
}

export const profileView = (p: Profile) => ({
  address: p.address,
  city: p.city,
  location: { lat: p.lat, lng: p.lng },
  diet: p.diet,
  allergens: p.allergens,
  budget: p.budgetPaise === null ? null : toRupees(p.budgetPaise),
});
