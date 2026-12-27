import { createEvalUser } from "@/lib/accounts";
import { clientIp, handle, readBody } from "@/lib/http";
import { evalProfileInput } from "@/lib/profile";
import { rateLimit } from "@/lib/rate-limit";

export const POST = (request: Request) =>
  handle(async (db) => {
    await rateLimit(db, `eval:${clientIp(request)}`, 600, 3600);
    return { token: (await createEvalUser(db, await readBody(request, evalProfileInput))).token };
  });
