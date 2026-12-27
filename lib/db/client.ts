import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const LOCAL_DIR = ".pglite";
const cache = globalThis as unknown as { twiggyDb?: Promise<Db> };

/** Neon when DATABASE_URL is set, otherwise an embedded Postgres for local development. */
async function connect(migrate: boolean): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import("@neondatabase/serverless");
    const { drizzle } = await import("drizzle-orm/neon-serverless");
    const db = drizzle(new Pool({ connectionString: url }), { schema });
    if (migrate) {
      const migrator = await import("drizzle-orm/neon-serverless/migrator");
      await migrator.migrate(db, { migrationsFolder: "drizzle" });
    }
    return db;
  }
  if (process.env.VERCEL) throw new Error("DATABASE_URL is not set");
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const db = drizzle(new PGlite(LOCAL_DIR), { schema });
  if (migrate) {
    const migrator = await import("drizzle-orm/pglite/migrator");
    await migrator.migrate(db, { migrationsFolder: "drizzle" });
  }
  return db;
}

export function getDb(): Promise<Db> {
  cache.twiggyDb ??= connect(false).catch((error) => {
    cache.twiggyDb = undefined;
    throw error;
  });
  return cache.twiggyDb;
}

export const connectAndMigrate = () => connect(true);
