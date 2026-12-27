"use client";

import { useEffect, useState } from "react";
import { rupees } from "@/lib/money";
import { ORDER_STATUSES, type OrderStatus } from "@/lib/order-status";
import { api, errorText, type Order } from "./api";

const LABELS: Record<OrderStatus, string> = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  OUT_FOR_DELIVERY: "On the way",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};
interface Update {
  status: OrderStatus;
  can_cancel: boolean;
}

/** Follows one order live. The server pushes each status change. */
export function OrderCard({ order }: { order: Order }) {
  const [update, setUpdate] = useState<Update>({ status: order.status, can_cancel: order.can_cancel });
  const [error, setError] = useState("");

  useEffect(() => {
    const events = new EventSource(`/api/orders/${order.order_id}/events`);
    events.onmessage = (event) => {
      const next = JSON.parse(event.data) as Update;
      setUpdate(next);
      if (next.status === "DELIVERED" || next.status === "CANCELLED") events.close();
    };
    return () => events.close();
  }, [order.order_id]);

  async function cancel() {
    try {
      setUpdate(await api<Order>(`/api/orders/${order.order_id}/cancel`, "POST"));
    } catch (cause) {
      setError(errorText(cause));
    }
  }

  const reached = update.status === "CANCELLED" ? -1 : ORDER_STATUSES.indexOf(update.status);
  return (
    <section className="card order" aria-label="Order status">
      <div className="line">
        <h3>{order.restaurant.name}</h3>
        <strong>{rupees(order.total)}</strong>
      </div>
      <p aria-live="polite" className={update.status === "CANCELLED" ? "warn" : "ok"}>
        {LABELS[update.status]}
      </p>
      <ol className="steps">
        {ORDER_STATUSES.map((status, i) => (
          <li key={status} className={i <= reached ? "done" : ""}>
            {LABELS[status]}
          </li>
        ))}
      </ol>
      {update.can_cancel && (
        <button type="button" onClick={cancel}>
          Cancel order
        </button>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  );
}
