import { describe, expect, it } from "vitest";
import { afterTool, beforeTool, emptyState, hear, readyToPlace } from "@/lib/genie/state";
import { isClearYes, isHinglish, statedAllergens, statedLimit } from "@/lib/genie/understand";

describe("isClearYes", () => {
  it.each([
    "yes",
    "Yes!",
    "ok place the order",
    "yep, go ahead please",
    "haan ji",
    "theek hai, kar do",
    "Yes, place the order",
    "sounds good",
    "हाँ",
  ])("accepts %s", (t) => expect(isClearYes(t)).toBe(true));
  it.each([
    "no",
    "yes but make it two",
    "yes?",
    "ok add a dosa",
    "not yes",
    "don't place the order",
    "yes cancel it",
    "order biryani",
    "nahi",
    "wait",
    "",
    "is it good",
    "is this ok",
    "ha ha",
    "yes 2",
  ])("rejects %s", (t) => expect(isClearYes(t)).toBe(false));
});

describe("statedLimit", () => {
  it.each([
    ["something spicy under 300", 300],
    ["below ₹1,500 please", 1500],
    ["max rs 250", 250],
    ["300 ke andar kuch", 300],
    ["200 se kam", 200],
  ])("%s", (t, n) => expect(statedLimit(t)).toBe(n));
  it.each([
    "arrives within 30 minutes",
    "under 45 min",
    "two dishes under 150 each",
    "under 100 or under 200",
    "chicken biryani for 2",
  ])("ignores %s", (t) => expect(statedLimit(t)).toBeNull());
});

describe("statedAllergens", () => {
  it.each([
    ["no peanuts please", ["peanut"]],
    ["I am allergic to soy", ["soy"]],
    ["jain food, gluten free", ["gluten"]],
    ["dinner without dairy", ["dairy"]],
    ["allergic to milk and cashews", ["dairy", "tree_nut"]],
  ])("%s", (t, a) => expect(statedAllergens(t)).toEqual(a));
  it.each(["peanut chikki please", "no butter on top", "egg fried rice", "no, prawn curry"])("ignores %s", (t) =>
    expect(statedAllergens(t)).toEqual([]),
  );
});

it("detects Hinglish", () => {
  expect(["kuch teekha chahiye", "haan", "मुझे खाना चाहिए"].map(isHinglish)).toEqual([true, true, true]);
  expect(["something spicy please", "order a masala dosa"].map(isHinglish)).toEqual([false, false]);
});

describe("consent", () => {
  const preview = (required_confirmations: string[]) => ({
    ok: true,
    data: { confirmation_id: "c", total: 1, required_confirmations },
  });
  it("needs one yes, or two above 2,000, and any other message resets the count", () => {
    let normal = afterTool(emptyState(), "preview_order", preview([]));
    expect(readyToPlace(normal.pending!)).toBe(false);
    normal = hear(normal, "yes").state;
    expect(readyToPlace(normal.pending!)).toBe(true);
    let high = hear(afterTool(emptyState(), "preview_order", preview(["confirm_high_value"])), "yes").state;
    expect(readyToPlace(high.pending!)).toBe(false);
    high = hear(high, "how long will it take?").state;
    high = hear(high, "yes").state;
    expect(readyToPlace(high.pending!)).toBe(false);
    expect(readyToPlace(hear(high, "yes").state.pending!)).toBe(true);
  });
  it("a yes with nothing to confirm confirms nothing", () => expect(hear(emptyState(), "yes").confirms).toBe(false));
  it("a cart change forgets the preview", () =>
    expect(
      afterTool(afterTool(emptyState(), "preview_order", preview([])), "add_to_cart", { ok: true, data: {} }).pending,
    ).toBeNull());
  it("never lets the model place, cancels only when asked, and adds stated limits", () => {
    expect(beforeTool(emptyState(), "yes", "place_order", { confirmation_id: "c" })).toHaveProperty("refusal");
    expect(beforeTool(emptyState(), "where is it", "cancel_order", {})).toHaveProperty("refusal");
    expect(beforeTool(emptyState(), "cancel my order", "cancel_order", {})).toHaveProperty("args");
    const state = hear(emptyState(), "under 300, no peanuts").state;
    expect(beforeTool(state, "", "preview_order", { max_total: 900 })).toEqual({
      args: { max_total: 300, avoid_allergens: ["peanut"] },
    });
  });
});
