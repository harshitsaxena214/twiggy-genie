import { logIn, loginInput } from "@/lib/accounts";
import { clientIp, handle, readBody, setSession } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";

export const POST = (request: Request) =>
  handle(async (db) => {
    const input = await readBody(request, loginInput);
    await rateLimit(db, `login:${clientIp(request)}:${input.email}`, 10, 900);
    await setSession((await logIn(db, input)).token);
    return { ok: true };
  });
