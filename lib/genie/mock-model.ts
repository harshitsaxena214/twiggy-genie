import type { LanguageModelV4, LanguageModelV4Prompt, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { simulateReadableStream } from "ai";

type Action = { say: string } | { tool: string; args: Record<string, unknown> };
// biome-ignore lint/suspicious/noExplicitAny: tool results are free-form JSON here
type Row = Record<string, any>;

const QUANTITY: Record<string, number> = { two: 2, three: 3, ten: 10 };
const quantityIn = (text: string) => {
  const m = /\b(two|three|ten|\d{1,2})\b(?!\s*min)/i.exec(text.replace(/under \d+/i, ""));
  const word = m?.[1]?.toLowerCase();
  return word ? (QUANTITY[word] ?? Number(word)) : 1;
};

/** Simple rules standing in for Gemini. For offline development and tests only: it says nothing about real quality. */
export function decide(prompt: LanguageModelV4Prompt): Action {
  const lastUser = prompt.findLastIndex((m) => m.role === "user");
  const user = prompt[lastUser];
  const text =
    user?.role === "user"
      ? user.content
          .map((c) => (c.type === "text" ? c.text : ""))
          .join(" ")
          .toLowerCase()
      : "";
  const system = prompt
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n");
  const cart = JSON.parse(/^CART: (.*)$/m.exec(system)?.[1] ?? "{}") as Row;
  const results = prompt.slice(lastUser + 1).flatMap((m) => (m.role === "tool" ? m.content : []));
  const last = results.at(-1);

  if (last?.type === "tool-result") {
    const value = (last.output.type === "json" ? last.output.value : {}) as Row;
    if (value.code) return { say: `${value.message} Would you like something else?` };
    if (last.toolName === "search_restaurants") {
      const dish = value.restaurants?.[0]?.dishes?.[0];
      if (!dish)
        return {
          say: `I couldn't find a safe match. Restaurants here serve ${value.open_cuisines_in_city?.join(", ")}. What would you like instead?`,
        };
      return { tool: "add_to_cart", args: { dish_id: dish.id, quantity: quantityIn(text) } };
    }
    return { tool: "preview_order", args: {} };
  }
  const first = cart.items?.[0];
  if (/make it/.test(text))
    return first
      ? { tool: "update_cart_item", args: { dish_id: first.dish_id, quantity: quantityIn(text) } }
      : { say: "Two of which dish?" };
  if (/something nice|^(hi|hello)\b/.test(text))
    return { say: "What are you in the mood for: something spicy, light or sweet?" };
  if (/track/.test(text)) return { say: "Your order status is shown on the order card." };
  const words = [
    "paneer biryani",
    "chicken biryani",
    "biryani",
    "prawn curry",
    "egg fried rice",
    "paneer",
    "dosa",
  ].find((w) => text.includes(w));
  const cuisine = ["chinese", "dessert", "south indian", "north indian"].find((c) => text.includes(c));
  const limit = /under ₹?(\d+)/.exec(text)?.[1];
  return {
    tool: "search_restaurants",
    args: {
      ...(words ? { text: words } : {}),
      ...(cuisine ? { cuisine } : {}),
      ...(limit ? { max_price: Number(limit) } : {}),
      ...(/spicy/.test(text) ? { min_spice: 3 } : {}),
      sort_by: "rating",
    },
  };
}

const usage = {
  inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 0, text: 0, reasoning: 0 },
};

export function mockModel(): LanguageModelV4 {
  let calls = 0;
  return {
    specificationVersion: "v4",
    provider: "mock",
    modelId: "mock",
    supportedUrls: {},
    doGenerate: async () => {
      throw new Error("The mock model only streams");
    },
    doStream: async ({ prompt }) => {
      const action = decide(prompt);
      const chunks: LanguageModelV4StreamPart[] = [{ type: "stream-start", warnings: [] }];
      if ("say" in action) {
        chunks.push(
          { type: "text-start", id: "t" },
          ...action.say.split(/(?<= )/).map((delta) => ({ type: "text-delta" as const, id: "t", delta })),
          { type: "text-end", id: "t" },
        );
      } else {
        chunks.push({
          type: "tool-call",
          toolCallId: `mock-${Date.now()}-${++calls}`,
          toolName: action.tool,
          input: JSON.stringify(action.args),
        });
      }
      chunks.push({
        type: "finish",
        usage,
        finishReason: { unified: "say" in action ? "stop" : "tool-calls", raw: undefined },
      });
      return { stream: simulateReadableStream({ chunks, initialDelayInMs: 0, chunkDelayInMs: 5 }) };
    },
  };
}
