import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { Db } from "./db/client";
import { apiTokens } from "./db/schema";

export type TokenKind = "session" | "mcp";
const DAY_MS = 86_400_000;
export const TOKEN_DAYS: Record<TokenKind, number> = { session: 7, mcp: 30 };

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function issueToken(db: Db, userId: string, kind: TokenKind, ttlMs = TOKEN_DAYS[kind] * DAY_MS) {
  const token = `twg_${randomBytes(32).toString("base64url")}`;
  const expiresAt = new Date(Date.now() + ttlMs);
  await db.insert(apiTokens).values({ tokenHash: hash(token), userId, kind, expiresAt });
  return { token, expiresAt };
}

export async function userIdForToken(db: Db, token: string, kind: TokenKind): Promise<string | null> {
  const [row] = await db
    .select({ userId: apiTokens.userId })
    .from(apiTokens)
    .where(and(eq(apiTokens.tokenHash, hash(token)), eq(apiTokens.kind, kind), gt(apiTokens.expiresAt, new Date())));
  return row?.userId ?? null;
}

export const bearerToken = (request: Request) =>
  /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];

export async function revokeToken(db: Db, token: string) {
  await db.delete(apiTokens).where(eq(apiTokens.tokenHash, hash(token)));
}
