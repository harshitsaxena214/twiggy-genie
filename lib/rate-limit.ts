import { sql } from "drizzle-orm";
import type { Db } from "./db/client";
import { rateLimits } from "./db/schema";
import { AppError } from "./errors";

/**
 * Fixed window counter in one upsert, so parallel requests cannot slip past it.
 * Returns null when a slot was taken, or how long to wait in milliseconds.
 */
export async function takeSlot(db: Db, key: string, max: number, windowSeconds: number): Promise<number | null> {
  if (max < 1) return windowSeconds * 1000;
  const resetAt = sql`now() + make_interval(secs => ${windowSeconds})`;
  const expired = sql`${rateLimits.resetAt} <= now()`;
  const taken = await db
    .insert(rateLimits)
    .values({ key, count: 1, resetAt })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${expired} then 1 else ${rateLimits.count} + 1 end`,
        resetAt: sql`case when ${expired} then ${resetAt} else ${rateLimits.resetAt} end`,
      },
      setWhere: sql`${expired} or ${rateLimits.count} < ${max}`,
    })
    .returning({ key: rateLimits.key });
  if (taken.length) return null;
  const [row] = await db
    .select({ resetAt: rateLimits.resetAt })
    .from(rateLimits)
    .where(sql`${rateLimits.key} = ${key}`);
  return Math.max(0, (row?.resetAt.getTime() ?? 0) - Date.now());
}

export async function rateLimit(db: Db, key: string, max: number, windowSeconds: number) {
  if ((await takeSlot(db, key, max, windowSeconds)) !== null) {
    throw new AppError("RATE_LIMITED", "Too many requests.", "Wait a little and try again.", 429);
  }
}
