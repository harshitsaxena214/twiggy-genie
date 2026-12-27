import { handle, requireUser } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { issueToken } from "@/lib/tokens";

export const POST = (request: Request) =>
  handle(async (db) => {
    const userId = await requireUser(db, request);
    await rateLimit(db, `token:${userId}`, 20, 3600);
    const { token, expiresAt } = await issueToken(db, userId, "mcp");
    return { token, expires_at: expiresAt.toISOString() };
  }, 201);
