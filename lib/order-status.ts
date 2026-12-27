export const ORDER_STATUSES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number] | "CANCELLED";

export function stepSeconds(): number {
  const n = Number(process.env.ORDER_STEP_SECONDS);
  return Number.isFinite(n) && n > 0 ? n : 60;
}

export function orderStatus(
  placedAt: Date,
  cancelledAt: Date | null,
  now = new Date(),
  step = stepSeconds(),
): OrderStatus {
  if (cancelledAt) return "CANCELLED";
  const passed = Math.floor((now.getTime() - placedAt.getTime()) / 1000 / step);
  return ORDER_STATUSES[Math.max(passed, 0)] ?? "DELIVERED";
}

export const canCancel = (status: OrderStatus) => status === "PLACED" || status === "ACCEPTED";
