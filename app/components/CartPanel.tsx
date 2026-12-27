"use client";

import { useState } from "react";
import { rupees } from "@/lib/money";
import { api, type Cart, errorText, type Order, type Preview } from "./api";
import { OrderCard } from "./OrderCard";
import { PreviewCard } from "./PreviewCard";

interface Props {
  cart: Cart | null;
  onChange: () => Promise<void>;
}

/** Works without any AI model: change quantities, review and order with buttons. */
export function CartPanel({ cart, onChange }: Props) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [askedTwice, setAskedTwice] = useState(false);
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (cause) {
      setPreview(null);
      setError(errorText(cause));
    }
    await onChange();
    setBusy(false);
  }

  const setQuantity = (dish_id: string, quantity: number) =>
    run(async () => {
      setPreview(null);
      await api("/api/cart", "PATCH", { dish_id, quantity });
    });

  const review = () =>
    run(async () => {
      setOrder(null);
      setAskedTwice(false);
      setPreview(await api<Preview>("/api/orders/preview", "POST", {}));
    });

  const place = (current: Preview) => {
    const needs = current.required_confirmations;
    if (needs.includes("confirm_high_value") && !askedTwice) return setAskedTwice(true);
    return run(async () => {
      setOrder(
        await api<Order>("/api/orders", "POST", {
          confirmation_id: current.confirmation_id,
          confirm_high_value: needs.includes("confirm_high_value"),
          confirm_over_budget: needs.includes("confirm_over_budget"),
        }),
      );
      setPreview(null);
    });
  };

  return (
    <aside className="cart" aria-label="Your cart">
      <h2>Your cart</h2>
      {!cart?.items.length && !order && <p className="muted">Nothing here yet. Ask Genie for something tasty.</p>}
      {cart?.restaurant && <p className="muted">From {cart.restaurant.name}</p>}
      <ul className="lines">
        {cart?.items.map((item) => (
          <li key={item.dish_id}>
            <div className="line">
              <span>{item.name}</span>
              <span>{rupees(item.line_total)}</span>
            </div>
            <div className="quantity">
              <button
                type="button"
                disabled={busy}
                aria-label={`One less ${item.name}`}
                onClick={() => setQuantity(item.dish_id, item.quantity - 1)}
              >
                −
              </button>
              <span>{item.quantity}</span>
              <button
                type="button"
                disabled={busy}
                aria-label={`One more ${item.name}`}
                onClick={() => setQuantity(item.dish_id, item.quantity + 1)}
              >
                +
              </button>
            </div>
            {item.blocked_reasons.map((reason) => (
              <p key={reason} className="error">
                {reason}
              </p>
            ))}
          </li>
        ))}
      </ul>
      {cart && cart.items.length > 0 && (
        <>
          <div className="line total">
            <span>Total</span>
            <span>{rupees(cart.total)}</span>
          </div>
          <p className="muted">About {cart.eta_minutes} minutes</p>
          {!preview && (
            <button type="button" className="primary" disabled={busy} onClick={review}>
              Review order
            </button>
          )}
        </>
      )}
      {preview && (
        <PreviewCard preview={preview}>
          {askedTwice && (
            <p role="alert" className="warn">
              Are you sure? This order is {rupees(preview.total)}.
            </p>
          )}
          <button type="button" className="primary" disabled={busy} onClick={() => place(preview)}>
            {askedTwice ? "Yes, I am sure" : "Place order"}
          </button>
        </PreviewCard>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {order && <OrderCard key={order.order_id} order={order} />}
    </aside>
  );
}
