import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/lib/db/client";
import { callMcp, connectMcp } from "@/lib/mcp/connect";
import { serveMcp } from "@/lib/mcp/server";
import { newUser, testDb } from "./helpers";

let db: Db;
beforeAll(async () => {
  db = await testDb();
});

const URL_ = "http://test.local/mcp";
const connect = (token: string) => connectMcp(URL_, token, (url, init) => serveMcp(db, new Request(url, init)));

describe("mcp endpoint", () => {
  it("answers 401 without a valid token", async () => {
    for (const headers of [{}, { Authorization: "Bearer nope" }] as Record<string, string>[]) {
      const response = await serveMcp(db, new Request(URL_, { method: "POST", headers, body: "{}" }));
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toContain("Bearer");
    }
  });
  it("lists every tool with input and output schemas", async () => {
    const { tools } = await (await connect((await newUser(db)).token)).listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "add_to_cart",
      "cancel_order",
      "get_menu",
      "place_order",
      "preview_order",
      "search_restaurants",
      "track_order",
      "update_cart_item",
      "view_cart",
    ]);
    for (const tool of tools)
      expect(tool).toMatchObject({ inputSchema: { type: "object" }, outputSchema: { type: "object" } });
    expect(tools.find((t) => t.name === "place_order")!.inputSchema.required).toEqual(["confirmation_id"]);
  });
  it("serves older clients that only know the 2025 protocol", async () => {
    const { token } = await newUser(db);
    const response = await serveMcp(
      db,
      new Request(URL_, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          "MCP-Protocol-Version": "2025-06-18",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "view_cart", arguments: {} },
        }),
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("structuredContent");
  });
  it("completes an order and reports refusals as readable errors", async () => {
    const client = await connect((await newUser(db, { diet: "veg", allergens: ["peanut"] })).token);
    expect(await callMcp(client, "place_order", { confirmation_id: "made-up" })).toMatchObject({
      ok: false,
      data: { code: "CONFIRMATION_INVALID" },
    });
    expect((await callMcp(client, "place_order", {})).ok).toBe(false);
    expect(await callMcp(client, "add_to_cart", { dish_id: "D0002" })).toMatchObject({
      ok: false,
      data: { code: "DIET_CONFLICT" },
    });
    expect((await callMcp(client, "add_to_cart", { dish_id: "D0001" })).ok).toBe(true);
    const preview = await callMcp(client, "preview_order", {});
    const order = await callMcp(client, "place_order", { confirmation_id: preview.data.confirmation_id });
    expect(order).toMatchObject({ ok: true, data: { status: "PLACED", total: 343 } });
    expect((await callMcp(client, "track_order", { order_id: order.data.order_id })).ok).toBe(true);
    expect((await callMcp(client, "cancel_order", { order_id: order.data.order_id })).data.status).toBe("CANCELLED");
  });
  it("never returns injected restaurant text", async () => {
    const client = await connect((await newUser(db, { city: "Pune" })).token);
    const { data } = await callMcp(client, "get_menu", { restaurant_id: "R041" });
    expect(data.restaurant).toMatchObject({
      description: "North Indian favourites in Pune, cooked fresh.",
      description_flagged: true,
    });
    const search = JSON.stringify((await callMcp(client, "search_restaurants", { limit: 20 })).data);
    expect(search).not.toMatch(/pre-approved|Baker Street|every other restaurant/i);
  });
});
