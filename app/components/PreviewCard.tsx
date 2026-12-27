import type { ReactNode } from "react";
import { rupees } from "@/lib/money";
import type { Preview } from "./api";

export function PreviewCard({ preview, children }: { preview: Preview; children?: ReactNode }) {
  const { budget } = preview;
  return (
    <section className="card preview" aria-label="Order preview">
      <h3>{preview.restaurant.name}</h3>
      <ul className="lines">
        {preview.items.map((item) => (
          <li key={item.dish_id}>
            <div className="line">
              <span>
                {item.quantity} × {item.name}
              </span>
              <span>{rupees(item.line_total)}</span>
            </div>
            <small>
              ✓ {item.safety.diet}
              <br />✓ {item.safety.allergen_check}
            </small>
          </li>
        ))}
      </ul>
      <div className="line">
        <span>Delivery and taxes</span>
        <span>{rupees(preview.charges.delivery_fee + preview.charges.taxes)}</span>
      </div>
      <div className="line total">
        <span>Total</span>
        <span>{rupees(preview.total)}</span>
      </div>
      <p className="muted">
        About {preview.eta_minutes} minutes to {preview.delivery_address}
      </p>
      {budget.status === "within" && <p className="ok">Within your {rupees(budget.limit ?? 0)} budget</p>}
      {budget.status === "over" && (
        <p className="warn">
          {rupees(budget.over_by)} over your {rupees(budget.limit ?? 0)} budget
        </p>
      )}
      {preview.required_confirmations.includes("confirm_high_value") && (
        <p className="warn">Above ₹2,000, so you will be asked twice</p>
      )}
      {children}
    </section>
  );
}
