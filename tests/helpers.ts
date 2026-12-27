import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { expect } from "vitest";
import { createEvalUser } from "@/lib/accounts";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { seed } from "@/lib/db/seed";
import { evalProfileInput } from "@/lib/profile";
import { userIdForToken } from "@/lib/tokens";

export async function testDb(): Promise<Db> {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  await seed(db);
  return db;
}

export async function newUser(db: Db, profile: Record<string, unknown> = {}) {
  const { token } = await createEvalUser(
    db,
    evalProfileInput.parse({ diet: "nonveg", allergens: [], city: "Bengaluru", ...profile }),
  );
  return { token, userId: (await userIdForToken(db, token, "mcp"))! };
}

export const failsWith = (work: Promise<unknown>, code: string) => expect(work).rejects.toMatchObject({ code });
