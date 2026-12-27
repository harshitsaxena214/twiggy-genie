import { placeInput, placeOrder } from "@/lib/checkout";
import { handle, readBody, requireUser } from "@/lib/http";
import { listOrders } from "@/lib/orders";

export const GET = (request: Request) =>
  handle(async (db) => ({ orders: await listOrders(db, await requireUser(db, request)) }));

export const POST = (request: Request) =>
  handle(async (db) => {
    const userId = await requireUser(db, request);
    return placeOrder(db, userId, await readBody(request, placeInput));
  }, 201);
