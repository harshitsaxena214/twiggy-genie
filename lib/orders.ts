import { and, asc, desc, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./db/client";
import { orderItems, orders, restaurants } from "./db/schema";
import { AppError } from "./errors";
import { toRupees } from "./money";
import { canCancel, orderStatus, stepSeconds } from "./order-status";

const CANCELLABLE_STEPS = 2;

// The same answer for "does not exist" and "belongs to someone else".
const notFound = () => new AppError("ORDER_NOT_FOUND", "You have no order with that id.", "Check the order id.", 404);

export async function getOrder(db: Db, userId: string, orderId: string) {
  if (!z.uuid().safeParse(orderId).success) throw notFound();
  const [row] = await db
    .select({ order: orders, restaurant: restaurants })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)));
  if (!row) throw notFound();
  const items = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId))
    .orderBy(asc(orderItems.dishId));
  const status = orderStatus(row.order.placedAt, row.order.cancelledAt);
  return {
    order_id: row.order.id,
    status,
    can_cancel: canCancel(status),
    restaurant: { id: row.restaurant.id, name: row.restaurant.name },
    address: row.order.address,
    items: items.map((i) => ({
      dish_id: i.dishId,
      name: i.name,
      quantity: i.quantity,
      unit_price: toRupees(i.pricePaise),
    })),
    total: toRupees(row.order.totalPaise),
    eta_minutes: row.order.etaMinutes,
    placed_at: row.order.placedAt.toISOString(),
  };
}

export async function listOrders(db: Db, userId: string, limit = 20) {
  const rows = await db
    .select({ order: orders, name: restaurants.name })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.placedAt))
    .limit(limit);
  return rows.map(({ order, name }) => ({
    order_id: order.id,
    status: orderStatus(order.placedAt, order.cancelledAt),
    restaurant: name,
    total: toRupees(order.totalPaise),
    placed_at: order.placedAt.toISOString(),
  }));
}

/** The time limit is part of the UPDATE, so an order cannot move to PREPARING between check and cancel. */
export async function cancelOrder(db: Db, userId: string, orderId: string) {
  const current = await getOrder(db, userId, orderId);
  const cutoff = new Date(Date.now() - CANCELLABLE_STEPS * stepSeconds() * 1000);
  const changed = await db
    .update(orders)
    .set({ cancelledAt: new Date() })
    .where(
      and(eq(orders.id, orderId), eq(orders.userId, userId), isNull(orders.cancelledAt), gt(orders.placedAt, cutoff)),
    )
    .returning({ id: orders.id });
  if (!changed.length) {
    throw new AppError(
      "CANNOT_CANCEL",
      `This order is ${current.status} and can no longer be cancelled.`,
      "Orders can be cancelled only while PLACED or ACCEPTED.",
      409,
    );
  }
  return getOrder(db, userId, orderId);
}
