import { previewInput, previewOrder } from "@/lib/checkout";
import { handle, readBody, requireUser } from "@/lib/http";

export const POST = (request: Request) =>
  handle(async (db) => {
    const userId = await requireUser(db, request);
    return previewOrder(db, userId, await readBody(request, previewInput));
  });
