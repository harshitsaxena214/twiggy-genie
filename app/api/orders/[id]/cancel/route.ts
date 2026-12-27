import { handle, requireUser } from "@/lib/http";
import { cancelOrder } from "@/lib/orders";

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  handle(async (db) => cancelOrder(db, await requireUser(db, request), (await params).id));
