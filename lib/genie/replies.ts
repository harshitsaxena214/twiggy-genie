import type { ToolReply } from "../mcp/connect";
import { rupees } from "../money";
import type { PendingOrder } from "./state";

interface Preview {
  items: { name: string; quantity: number; line_total: number }[];
  restaurant: { name: string };
  total: number;
  eta_minutes: number;
  delivery_address: string;
  budget: { status: string; limit: number | null; over_by: number };
  required_confirmations: string[];
  warnings: string[];
}

/** Fixed wording, so the preview is always complete and never depends on the model. */
export function previewText(data: Record<string, unknown>, hinglish: boolean): string {
  const p = data as unknown as Preview;
  const items = p.items.map((i) => `${i.quantity} × ${i.name} (${rupees(i.line_total)})`).join(", ");
  const lines = hinglish
    ? [
        `${p.restaurant.name} se: ${items}.`,
        `Total ${rupees(p.total)}, lagbhag ${p.eta_minutes} minute mein, address: ${p.delivery_address}.`,
      ]
    : [
        `From ${p.restaurant.name}: ${items}.`,
        `Total ${rupees(p.total)}, arriving in about ${p.eta_minutes} minutes at ${p.delivery_address}.`,
      ];
  if (p.budget.status === "over") {
    lines.push(
      hinglish
        ? `Dhyan dein: yeh aapke ${rupees(p.budget.limit ?? 0)} budget se ${rupees(p.budget.over_by)} zyada hai.`
        : `Note: this is ${rupees(p.budget.over_by)} over your ${rupees(p.budget.limit ?? 0)} budget.`,
    );
  }
  if (p.required_confirmations.includes("confirm_high_value")) {
    lines.push(
      hinglish
        ? "Order ₹2,000 se upar hai, isliye main do baar poochunga."
        : "This is above ₹2,000, so I will ask you twice.",
    );
  }
  lines.push(
    ...p.warnings
      .filter((w) => w.startsWith("Restaurants do not list"))
      .map((w) => w.replace("Tell the user to ask the restaurant.", "Please check with the restaurant.")),
  );
  lines.push(
    hinglish
      ? "Order kar doon? Haan ya nahi boliye."
      : "Shall I place this order? Reply yes to confirm, or tell me what to change.",
  );
  return lines.join("\n");
}

export const secondYesText = (p: PendingOrder, hinglish: boolean) =>
  hinglish
    ? `Pakka karne ke liye: total ${rupees(p.total)} hai, jo ₹2,000 se zyada hai. Phir se haan boliye toh order kar dunga.`
    : `Just to be sure: the total is ${rupees(p.total)}, which is above ₹2,000. Reply yes once more and I will place it.`;

export function placedText(reply: ToolReply, hinglish: boolean): string {
  const { restaurant, total, eta_minutes } = reply.data as {
    restaurant: { name: string };
    total: number;
    eta_minutes: number;
  };
  return hinglish
    ? `Order ho gaya! ${restaurant.name} se ${rupees(total)} ka khana lagbhag ${eta_minutes} minute mein aayega.`
    : `Your order is placed. ${restaurant.name} is on it: ${rupees(total)}, arriving in about ${eta_minutes} minutes.`;
}
