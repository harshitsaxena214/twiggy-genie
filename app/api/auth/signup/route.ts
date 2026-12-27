import { signUp, signupInput } from "@/lib/accounts";
import { clientIp, handle, readBody, setSession } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";

export const POST = (request: Request) =>
  handle(async (db) => {
    await rateLimit(db, `signup:${clientIp(request)}`, 20, 3600);
    await setSession((await signUp(db, await readBody(request, signupInput))).token);
    return { ok: true };
  }, 201);
