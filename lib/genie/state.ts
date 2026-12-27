import type { ToolReply } from "../mcp/connect";
import { isClearYes, statedAllergens, statedLimit } from "./understand";

export interface PendingOrder {
  confirmationId: string;
  total: number;
  needsSecondYes: boolean;
  yesCount: number;
  overBudget: boolean;
}
export interface GenieState {
  pending: PendingOrder | null;
  maxTotal: number | null;
  avoid: string[];
}

export const emptyState = (): GenieState => ({ pending: null, maxTotal: null, avoid: [] });

/** Applies what the user just said. Only this function can move an order towards being placed. */
export function hear(state: GenieState, text: string): { state: GenieState; confirms: boolean } {
  const yes = isClearYes(text);
  const pending = state.pending && { ...state.pending, yesCount: yes ? state.pending.yesCount + 1 : 0 };
  return {
    confirms: yes && pending !== null,
    state: {
      pending,
      maxTotal: statedLimit(text) ?? state.maxTotal,
      avoid: [...new Set([...state.avoid, ...statedAllergens(text)])],
    },
  };
}

export const readyToPlace = (p: PendingOrder) => p.yesCount >= (p.needsSecondYes ? 2 : 1);

interface Refusal {
  code: string;
  message: string;
  next_step: string;
}

/** Checks and completes a tool call the model wants to make. */
export function beforeTool(
  state: GenieState,
  userText: string,
  name: string,
  args: Record<string, unknown>,
): { args: Record<string, unknown> } | { refusal: Refusal } {
  if (name === "place_order") {
    return {
      refusal: {
        code: "NEEDS_USER_YES",
        message: "Only the user can confirm an order.",
        next_step: "Show a preview and ask them to reply yes.",
      },
    };
  }
  if (name === "cancel_order" && !/\b(cancel|radd|cancle)\b/i.test(userText)) {
    return {
      refusal: {
        code: "NEEDS_USER_REQUEST",
        message: "The user did not ask to cancel.",
        next_step: "Ask them if they want to cancel.",
      },
    };
  }
  const next = { ...args };
  if (["search_restaurants", "add_to_cart", "preview_order"].includes(name) && state.avoid.length) {
    next.avoid_allergens = [
      ...new Set([...(Array.isArray(args.avoid_allergens) ? args.avoid_allergens : []), ...state.avoid]),
    ];
  }
  if (name === "preview_order" && state.maxTotal !== null) {
    next.max_total = Math.min(state.maxTotal, typeof args.max_total === "number" ? args.max_total : Infinity);
  }
  return { args: next };
}

/** True when the user asked to order "from X" and the search for X found nothing. */
export function isMissingPlace(userText: string, args: Record<string, unknown>, reply: ToolReply): boolean {
  if (!reply.ok || reply.data.total_restaurants !== 0 || typeof args.text !== "string") return false;
  const name = args.text.trim().toLowerCase();
  return name !== "" && userText.toLowerCase().includes(`from ${name}`);
}

export const missingPlaceRefusal: Refusal = {
  code: "NAMED_RESTAURANT_NOT_FOUND",
  message: "The user named a restaurant that does not exist here, so nothing was added.",
  next_step: "Tell them it was not found, name one real alternative and ask if they want it.",
};

/** Remembers what a tool did. A new preview always starts with zero yeses. */
export function afterTool(state: GenieState, name: string, reply: ToolReply): GenieState {
  if (!reply.ok) return state;
  if (name === "add_to_cart" || name === "update_cart_item") return { ...state, pending: null };
  if (name === "place_order") return { ...state, pending: null, maxTotal: null };
  if (name !== "preview_order") return state;
  const needs = reply.data.required_confirmations as string[];
  return {
    ...state,
    pending: {
      confirmationId: String(reply.data.confirmation_id),
      total: Number(reply.data.total),
      yesCount: 0,
      needsSecondYes: needs.includes("confirm_high_value"),
      overBudget: needs.includes("confirm_over_budget"),
    },
  };
}
