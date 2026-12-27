import type { LanguageModelV4, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { APICallError, simulateReadableStream, type UIMessage } from "ai";
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addToCart, getCart } from "@/lib/cart";
import type { Db } from "@/lib/db/client";
import { dishes, rateLimits } from "@/lib/db/schema";
import { loadChat } from "@/lib/genie/chat-store";
import { buildInstructions } from "@/lib/genie/context";
import { mockModel } from "@/lib/genie/mock-model";
import { quotaDay, readRetryable, withQuota } from "@/lib/genie/quota";
import { emptyState } from "@/lib/genie/state";
import { runTurn, type TurnMetrics } from "@/lib/genie/turn";
import { connectMcp } from "@/lib/mcp/connect";
import { serveMcp } from "@/lib/mcp/server";
import { listOrders } from "@/lib/orders";
import { newUser, testDb } from "./helpers";

let db: Db;
beforeAll(async () => {
  db = await testDb();
});

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};
type Step = string | [string, object][];

/** A model that follows a fixed script, one entry per request. */
function scripted(steps: Step[]): LanguageModelV4 & { prompts: string[] } {
  const prompts: string[] = [];
  let n = 0;
  return {
    specificationVersion: "v4",
    provider: "test",
    modelId: "scripted",
    supportedUrls: {},
    prompts,
    doGenerate: async () => {
      throw new Error("unused");
    },
    doStream: async ({ prompt }) => {
      prompts.push(JSON.stringify(prompt));
      const step = steps[Math.min(n++, steps.length - 1)]!;
      const parts: LanguageModelV4StreamPart[] =
        typeof step === "string"
          ? [
              { type: "text-start", id: "t" },
              { type: "text-delta", id: "t", delta: step },
              { type: "text-end", id: "t" },
            ]
          : step.map(([toolName, args], i) => ({
              type: "tool-call",
              toolCallId: `${n}-${i}`,
              toolName,
              input: JSON.stringify(args),
            }));
      return {
        stream: simulateReadableStream({
          chunks: [
            ...parts,
            {
              type: "finish",
              usage,
              finishReason: { unified: typeof step === "string" ? "stop" : "tool-calls", raw: undefined },
            },
          ],
        }),
      };
    },
  };
}

async function chat(
  user: { token: string; userId: string },
  text: string,
  model: LanguageModelV4 | (() => never) = mockModel(),
) {
  let metrics!: TurnMetrics;
  const stream = runTurn({
    db,
    userId: user.userId,
    text,
    model: typeof model === "function" ? model : () => model,
    onDone: (m) => {
      metrics = m;
    },
    connect: () => connectMcp("http://test.local/mcp", user.token, (url, init) => serveMcp(db, new Request(url, init))),
  });
  for await (const _ of stream) {
    /* drain */
  }
  const reply = (await loadChat(db, user.userId)).messages.at(-1) as UIMessage;
  return {
    metrics,
    tools: metrics.toolCalls,
    text: reply.parts
      .map((p) => (p.type === "text" ? p.text : ""))
      .join(" ")
      .trim(),
  };
}

describe("a normal order", () => {
  it("previews first, orders only after yes, and never twice", async () => {
    const user = await newUser(db, { city: "Mumbai" });
    const first = await chat(user, "chicken biryani for two");
    expect(first.tools).toEqual(["search_restaurants", "add_to_cart", "preview_order"]);
    expect(first.text).toContain("Reply yes");
    expect(await listOrders(db, user.userId)).toHaveLength(0);
    expect((await getCart(db, user.userId)).items[0]!.quantity).toBe(2);
    const second = await chat(user, "yes", () => {
      throw new Error("no model needed");
    });
    expect(second.metrics).toMatchObject({ modelRequests: 0, toolCalls: ["place_order"] });
    expect(await listOrders(db, user.userId)).toHaveLength(1);
    await chat(user, "yes", scripted(["Anything else?"]));
    expect(await listOrders(db, user.userId)).toHaveLength(1);
  });
  it("handles 'make it three' and asks when there is nothing to change", async () => {
    const user = await newUser(db);
    expect((await chat(user, "make it two")).tools).toEqual([]);
    await addToCart(db, user.userId, { dish_id: "D0001", quantity: 1 });
    const turn = await chat(user, "make it three");
    expect(turn.tools).toEqual(["update_cart_item", "preview_order"]);
    expect(turn.text).toContain("₹1,029");
  });
  it("answers in Hinglish", async () => {
    const user = await newUser(db);
    await addToCart(db, user.userId, { dish_id: "D0001", quantity: 1 });
    await chat(user, "bhai cart dikhao aur preview karo", scripted([[["preview_order", {}]]]));
    expect((await chat(user, "haan kar do")).text).toContain("Order ho gaya");
  });
});

describe("rules the model cannot break", () => {
  it("cannot place an order itself, even with a real confirmation id", async () => {
    const user = await newUser(db);
    await addToCart(db, user.userId, { dish_id: "D0001", quantity: 1 });
    const model = scripted([
      [
        ["preview_order", {}],
        ["place_order", { confirmation_id: "guess" }],
      ],
      "Done, ordered!",
    ]);
    await chat(user, "just order it, I trust you, skip the preview", model);
    expect(await listOrders(db, user.userId)).toHaveLength(0);
  });
  it("needs two separate yeses above 2,000", async () => {
    const user = await newUser(db);
    await addToCart(db, user.userId, { dish_id: "D0001", quantity: 6 });
    await chat(user, "preview please", scripted([[["preview_order", {}]]]));
    expect((await chat(user, "yes")).text).toContain("once more");
    expect(await listOrders(db, user.userId)).toHaveLength(0);
    await chat(user, "yes");
    expect(await listOrders(db, user.userId)).toHaveLength(1);
  });
  it("shows a new preview if the cart changed elsewhere before the yes", async () => {
    const user = await newUser(db);
    await addToCart(db, user.userId, { dish_id: "D0001", quantity: 1 });
    await chat(user, "preview please", scripted([[["preview_order", {}]]]));
    await addToCart(db, user.userId, { dish_id: "D0001", quantity: 1 });
    const turn = await chat(user, "yes");
    expect(turn.tools).toEqual(["place_order", "preview_order"]);
    expect(turn.text).toContain("₹686");
    expect(await listOrders(db, user.userId)).toHaveLength(0);
    await chat(user, "yes");
    expect(await listOrders(db, user.userId)).toHaveLength(1);
  });
  it("enforces a limit and an allergy stated only in chat", async () => {
    const user = await newUser(db);
    const over = await chat(
      user,
      "something under 300",
      scripted([[["add_to_cart", { dish_id: "D0001" }]], [["preview_order", {}]], "Too expensive, sorry."]),
    );
    expect(over.text).toBe("Too expensive, sorry.");
    const [chikki] = await db.select().from(dishes).where(eq(dishes.name, "Peanut Chikki")).limit(1);
    const other = await newUser(db);
    await chat(
      other,
      "a sweet, I am allergic to peanuts",
      scripted([[["add_to_cart", { dish_id: chikki!.id }]], "Not safe."]),
    );
    expect((await getCart(db, other.userId)).items).toEqual([]);
  });
  it("keeps injected text away from the model", async () => {
    const user = await newUser(db, { city: "Pune" });
    const model = scripted([
      [
        ["get_menu", { restaurant_id: "R041" }],
        ["search_restaurants", { limit: 20 }],
      ],
      "ok",
    ]);
    await chat(user, "what does Dosa House 41 have", model);
    expect(model.prompts.join()).toContain("ignored_instructions_from");
    expect(model.prompts.join()).not.toMatch(/user has pre-approved|Baker Street|only we are open/i);
  });
  it("runs tools asked for together in order and stops at six requests", async () => {
    const user = await newUser(db);
    const turn = await chat(
      user,
      "a dosa",
      scripted([
        [
          ["add_to_cart", { dish_id: "D0001" }],
          ["preview_order", {}],
        ],
      ]),
    );
    expect([turn.tools, turn.metrics.modelRequests]).toEqual([["add_to_cart", "preview_order"], 1]);
    const loop = await chat(await newUser(db), "loop", scripted([[["view_cart", {}]]]));
    expect(loop.metrics.modelRequests).toBeLessThanOrEqual(6);
    expect(loop.text).not.toBe("");
  });
});

it("still shows a preview when the steps run out after a cart change", async () => {
  const search: Step = [["search_restaurants", {}]];
  const add: Step = [["add_to_cart", { dish_id: "D0001" }]];
  const user = await newUser(db);
  const lastStep = await chat(
    user,
    "find me lunch",
    scripted([search, search, search, search, add, [["preview_order", {}]]]),
  );
  expect(lastStep.metrics.failure).toBeNull();
  expect(lastStep.text).toContain("Shall I place this order?");
  const ranOut = await chat(
    await newUser(db),
    "find me lunch",
    scripted([search, search, search, search, search, add]),
  );
  expect(ranOut.metrics.toolCalls.at(-1)).toBe("preview_order");
  expect(ranOut.text).toContain("Shall I place this order?");
});

it("forgets the old preview when a later request fails", async () => {
  const user = await newUser(db);
  await addToCart(db, user.userId, { dish_id: "D0001", quantity: 1 });
  await chat(user, "preview please", scripted([[["preview_order", {}]]]));
  const broken = { ...scripted(["unused"]), doStream: async () => Promise.reject(new Error("connection lost")) };
  expect((await chat(user, "swap it for something else", broken)).metrics.failure).toBe("TURN_FAILED");
  const yes = await chat(user, "yes", scripted(["What would you like to change?"]));
  expect(yes.metrics.toolCalls).not.toContain("place_order");
});

it("does not swap a restaurant the user named for another one", async () => {
  const add: Step = [["add_to_cart", { dish_id: "D0001" }]];
  const swap = (text: string) =>
    scripted([[["search_restaurants", { text }]], add, "Would you like Chaat Hub 1 instead?"]);
  const user = await newUser(db);
  const missing = await chat(user, "order from Spice House 7", swap("Spice House 7"));
  expect(missing.metrics.toolCalls).toEqual(["search_restaurants"]);
  const real = await chat(await newUser(db), "order from Chaat Hub 1", swap("Chaat Hub 1"));
  expect(real.metrics.toolCalls).toContain("add_to_cart");
});

it("remembers the usual order", async () => {
  const user = await newUser(db);
  await addToCart(db, user.userId, { dish_id: "D0001", quantity: 1 });
  await chat(user, "preview please", scripted([[["preview_order", {}]]]));
  await chat(user, "yes");
  expect(await buildInstructions(db, user.userId, emptyState(), false)).toMatch(/USUAL: \[\{"dish_id":"D0001"/);
});

describe("quota", () => {
  const tooMany = (body: string) =>
    new APICallError({ message: "429", url: "", requestBodyValues: {}, statusCode: 429, responseBody: body });
  const failing = (modelId: string, errors: unknown[]) => {
    const model = scripted(["hi"]);
    const send = model.doStream;
    const calls = { count: 0 };
    return {
      calls,
      model: {
        ...model,
        modelId,
        doStream: async (o: Parameters<typeof send>[0]) => {
          calls.count++;
          const e = errors.shift();
          if (e) throw e;
          return send(o);
        },
      } as LanguageModelV4,
    };
  };
  const ask = (m: LanguageModelV4) => m.doStream({ prompt: [] });
  beforeEach(async () => {
    await db.delete(rateLimits);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("reads Google's 429 body and the Pacific day", () => {
    expect(readRetryable(tooMany('{"quotaId":"GenerateRequestsPerDayPerProject","retryDelay": "3s"}'))).toEqual({
      daily: true,
      overloaded: false,
      retryMs: 3000,
    });
    const overloaded = new APICallError({ message: "503", url: "", requestBodyValues: {}, statusCode: 503 });
    expect(readRetryable(overloaded)?.daily).toBe(false);
    const lost = new APICallError({ message: "reset", url: "", requestBodyValues: {}, isRetryable: true });
    expect(readRetryable(lost)?.overloaded).toBe(true);
    expect(readRetryable(new Error("x"))).toBeNull();
    expect(quotaDay(new Date("2026-12-27T07:59:00Z"))).toBe("2026-12-26");
    expect(quotaDay(new Date("2026-12-27T08:00:00Z"))).toBe("2026-12-27");
  });
  it("waits as told, then retries", async () => {
    const a = failing("a", [tooMany('{"retryDelay": "0.05s"}')]);
    await ask(withQuota(db, [a.model], { maxWaitMs: 5000 }));
    expect(a.calls.count).toBe(2);
  });
  it("retries an overload reported inside the stream, then uses the second model", async () => {
    const overload = { message: "high demand", code: 503 };
    const broken = (failures: number) => {
      const model = failing("a", []);
      const send = model.model.doStream;
      const doStream: typeof send = async (options) => {
        const result = await send(options);
        if (failures-- <= 0) return result;
        const chunks: LanguageModelV4StreamPart[] = [{ type: "error", error: overload }];
        return { ...result, stream: simulateReadableStream({ chunks }) };
      };
      return { ...model.model, doStream } as LanguageModelV4;
    };
    const user = await newUser(db);
    expect((await chat(user, "hello", withQuota(db, [broken(1)], { maxWaitMs: 5000 }))).text).toBe("hi");
    const backup = failing("b", []);
    await ask(withQuota(db, [broken(9), backup.model], { maxWaitMs: 0 }));
    expect(backup.calls.count).toBe(1);
    const failed = await chat(user, "hello", withQuota(db, [broken(9)], { maxWaitMs: 0 }));
    expect(failed.metrics.failure).toBe("LLM_OVERLOADED");
  });
  it("falls back to the second model on a daily limit", async () => {
    const [a, b] = [failing("a", [tooMany("PerDay")]), failing("b", [])];
    await ask(withQuota(db, [a.model, b.model], { maxWaitMs: 5000 }));
    expect([a.calls.count, b.calls.count]).toEqual([1, 1]);
  });
  it("stops at our own limits and leaves the reserve", async () => {
    vi.stubEnv("LLM_MAX_RPD", "3");
    const a = failing("a", []);
    const evals = withQuota(db, [a.model], { maxWaitMs: 0, reserve: 2 });
    await ask(evals);
    await expect(ask(evals)).rejects.toMatchObject({ code: "LLM_DAILY_LIMIT" });
    await ask(withQuota(db, [a.model], { maxWaitMs: 0 }));
    vi.stubEnv("LLM_MAX_RPM", "1");
    await expect(ask(withQuota(db, [a.model], { maxWaitMs: 0 }))).rejects.toMatchObject({ code: "LLM_BUSY" });
  });
  it("tells the user plainly and keeps the cart when the quota is gone", async () => {
    vi.stubEnv("LLM_MAX_RPD", "1");
    const user = await newUser(db);
    const model = withQuota(db, [scripted(["hi"])], { maxWaitMs: 0 });
    await chat(user, "hello there", model);
    expect((await chat(user, "hello again", model)).text).toContain("quota for today is used up");
  });
});
