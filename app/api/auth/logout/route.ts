import { cookies } from "next/headers";
import { handle, SESSION_COOKIE } from "@/lib/http";
import { revokeToken } from "@/lib/tokens";

export const POST = () =>
  handle(async (db) => {
    const jar = await cookies();
    const token = jar.get(SESSION_COOKIE)?.value;
    if (token) await revokeToken(db, token);
    jar.delete(SESSION_COOKIE);
    return { ok: true };
  });
