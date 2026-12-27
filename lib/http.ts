import { cookies } from "next/headers";
import type { ZodType } from "zod";
import { type Db, getDb } from "./db/client";
import { AppError } from "./errors";
import { bearerToken, TOKEN_DAYS, userIdForToken } from "./tokens";

export const SESSION_COOKIE = "twiggy_session";

/** Runs a route and turns every failure into a stable JSON error. Unknown errors never leak details. */
export async function handle(work: (db: Db) => Promise<unknown>, status = 200): Promise<Response> {
  try {
    return Response.json(await work(await getDb()), { status, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AppError) return Response.json({ error }, { status: error.status });
    console.error(error);
    return Response.json({ error: new AppError("INTERNAL", "Something went wrong.", "Try again.") }, { status: 500 });
  }
}

export function parse<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const details = result.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
  throw new AppError("INVALID_INPUT", details, "Correct the listed fields and try again.");
}

export const readBody = async <T>(request: Request, schema: ZodType<T>) =>
  parse(schema, await request.json().catch(() => undefined));

export const clientIp = (request: Request) => request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";

/** The user comes only from the session cookie or bearer token, never from a body or URL. */
export async function requireUser(db: Db, request: Request): Promise<string> {
  const bearer = bearerToken(request);
  const userId = bearer ? await userIdForToken(db, bearer, "mcp") : await sessionUser(db);
  if (!userId)
    throw new AppError("UNAUTHENTICATED", "You are not logged in.", "Log in or send a valid bearer token.", 401);
  return userId;
}

export async function sessionUser(db: Db): Promise<string | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? userIdForToken(db, token, "session") : null;
}

export async function setSession(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: TOKEN_DAYS.session * 86_400,
  });
}
