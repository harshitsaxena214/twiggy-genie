import { handle, requireUser } from "@/lib/http";
import { getOrder } from "@/lib/orders";

export const GET = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  handle(async (db) => getOrder(db, await requireUser(db, request), (await params).id));
