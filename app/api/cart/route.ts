import { addInput, addToCart, getCart, updateCartItem, updateInput } from "@/lib/cart";
import { handle, readBody, requireUser } from "@/lib/http";

export const GET = (request: Request) => handle(async (db) => getCart(db, await requireUser(db, request)));

export const POST = (request: Request) =>
  handle(async (db) => {
    const userId = await requireUser(db, request);
    return addToCart(db, userId, await readBody(request, addInput));
  });

export const PATCH = (request: Request) =>
  handle(async (db) => {
    const userId = await requireUser(db, request);
    return updateCartItem(db, userId, await readBody(request, updateInput));
  });
