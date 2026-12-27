import { connectAndMigrate } from "@/lib/db/client";
import { seed } from "@/lib/db/seed";

const target = process.env.DATABASE_URL ? "the DATABASE_URL database" : "the local .pglite database";
console.log(`Migrating and seeding ${target}`);
console.log("Seeded", await seed(await connectAndMigrate()));
process.exit(0);
