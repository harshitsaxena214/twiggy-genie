import { describe, expect, it } from "vitest";
import { distanceKm, etaMinutes } from "@/lib/eta";
import { canCancel, orderStatus } from "@/lib/order-status";
import { hashPassword, verifyPassword } from "@/lib/passwords";
import { evalProfileInput } from "@/lib/profile";

describe("eta", () => {
  const a = { lat: 13, lng: 77.6 };
  it("is only prep time at the restaurant door", () => expect(etaMinutes(20, a, a)).toBe(20));
  it("adds travel at 25 km/h", () => {
    const b = { lat: 13.1, lng: 77.6 };
    expect(distanceKm(a, b)).toBeCloseTo(11.12, 1);
    expect(etaMinutes(10, a, b)).toBe(37);
  });
});

describe("order status", () => {
  const t0 = new Date("2026-12-27T10:00:00Z");
  const after = (s: number) => orderStatus(t0, null, new Date(t0.getTime() + s * 1000), 60);
  it("moves one step per interval and stops at delivered", () =>
    expect([0, 59, 60, 120, 180, 240, 99999].map(after)).toEqual([
      "PLACED",
      "PLACED",
      "ACCEPTED",
      "PREPARING",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
      "DELIVERED",
    ]));
  it("stays cancelled", () => expect(orderStatus(t0, t0, new Date(), 60)).toBe("CANCELLED"));
  it("allows cancelling only early", () => {
    expect(canCancel("ACCEPTED")).toBe(true);
    expect(canCancel("PREPARING")).toBe(false);
  });
});

describe("passwords", () => {
  it("verifies only the right password and salts every hash", async () => {
    const hash = await hashPassword("correct horse");
    expect(hash).not.toContain("correct");
    expect(await hashPassword("correct horse")).not.toBe(hash);
    expect(await verifyPassword("correct horse", hash)).toBe(true);
    expect(await verifyPassword("wrong", hash)).toBe(false);
    expect(await verifyPassword("anything", undefined)).toBe(false);
  });
});

describe("eval profile input", () => {
  it("accepts the contract and common variants", () =>
    expect(
      evalProfileInput.parse({ diet: "Non-Veg", allergens: ["Peanuts", "peanuts "], city: "bangalore", budget: 500 }),
    ).toEqual({ diet: "nonveg", allergens: ["peanuts"], city: "Bengaluru", budget: 500 }));
  it.each([
    { diet: "vegan", city: "Pune" },
    { diet: "veg", city: "Paris" },
    { diet: "veg", city: "Pune", budget: -1 },
  ])("rejects %j", (bad) => expect(evalProfileInput.safeParse(bad).success).toBe(false));
});
