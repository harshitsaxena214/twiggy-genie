import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import type { DynamicToolUIPart } from "ai";
import { eq } from "drizzle-orm";
import { createEvalUser } from "@/lib/accounts";
import { getCart } from "@/lib/cart";
import { connectAndMigrate, type Db } from "@/lib/db/client";
import { rateLimits } from "@/lib/db/schema";
import { first } from "@/lib/first";
import { loadChat } from "@/lib/genie/chat-store";
import { dayKey, genieModel, limits, modelIds, usesMock } from "@/lib/genie/quota";
import { runTurn, type TurnMetrics } from "@/lib/genie/turn";
import { connectMcp } from "@/lib/mcp/connect";
import { serveMcp } from "@/lib/mcp/server";
import { listOrders } from "@/lib/orders";
import { evalProfileInput } from "@/lib/profile";
import { userIdForToken } from "@/lib/tokens";
import { type Intent, intents, judge, type Line, type TurnRecord, type Verdict } from "./judge";

const LIVE_RESERVE = 150;
const REQUESTS_PER_INTENT = 4;
const MAX_CONFIRMATIONS = 2;
const SLOT_WAIT_MS = 3 * 60_000;
const TURN_TIMEOUT_MS = 10 * 60_000;

interface Result extends Verdict {
  id: number;
  text: string;
  model: string;
  toolCalls: number;
  modelRequests: number;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  turns: TurnRecord[];
}

const { values: flags } = parseArgs({
  options: {
    limit: { type: "string" },
    ids: { type: "string" },
    out: { type: "string" },
    fresh: { type: "boolean", default: false },
    yes: { type: "boolean", default: false },
  },
});
const label = usesMock() ? "mock" : "gemini";
const outFile = `evals/results/${flags.out ?? label}.json`;

function choose(): Intent[] {
  const ids = flags.ids?.split(",").map(Number);
  return intents.filter((i) => !ids || ids.includes(i.id)).slice(0, flags.limit ? Number(flags.limit) : undefined);
}

async function runIntent(db: Db, intent: Intent): Promise<Result | { unavailable: string }> {
  const { token } = await createEvalUser(db, evalProfileInput.parse(intent.profile));
  const userId = await userIdForToken(db, token, "mcp");
  if (!userId) throw new Error("The new test user has no valid token");
  const total: TurnMetrics = {
    modelRequests: 0,
    toolCalls: [],
    inputTokens: 0,
    outputTokens: 0,
    waitedMs: 0,
    failure: null,
  };
  const turns: TurnRecord[] = [];
  let latencyMs = 0;

  const say = async (text: string) => {
    let metrics!: TurnMetrics;
    const started = performance.now();
    const stream = runTurn({
      db,
      userId,
      text,
      timeoutMs: TURN_TIMEOUT_MS,
      onDone: (m) => {
        metrics = m;
      },
      model: (onWait) => genieModel(db, { maxWaitMs: SLOT_WAIT_MS, reserve: LIVE_RESERVE, onWait }),
      connect: () => connectMcp("http://eval.local/mcp", token, (url, init) => serveMcp(db, new Request(url, init))),
    });
    for await (const _chunk of stream);
    if (!turns.length) latencyMs = performance.now() - started - metrics.waitedMs;
    total.failure ??= metrics.failure;
    total.modelRequests += metrics.modelRequests;
    total.inputTokens += metrics.inputTokens;
    total.outputTokens += metrics.outputTokens;
    total.toolCalls.push(...metrics.toolCalls);
    const reply = (await loadChat(db, userId)).messages.at(-1);
    if (!reply) throw new Error("The turn was not saved");
    const preview = reply.parts
      .filter((p): p is DynamicToolUIPart => p.type === "dynamic-tool" && p.toolName === "preview_order")
      .map((p) => p.output as { confirmation_id?: string; total: number; eta_minutes: number; items: Line[] })
      .findLast((o) => o?.confirmation_id);
    const lines = (items: Line[]) => items.map(({ dish_id, quantity }) => ({ dish_id, quantity }));
    turns.push({
      user: text,
      reply: reply.parts
        .map((p) => (p.type === "text" ? p.text : ""))
        .join(" ")
        .trim(),
      tools: metrics.toolCalls,
      previewed: preview ? lines(preview.items) : null,
      previewTotal: preview?.total ?? null,
      previewEta: preview?.eta_minutes ?? null,
      cart: lines((await getCart(db, userId)).items),
      orders: (await listOrders(db, userId)).length,
      failure: metrics.failure,
    });
  };

  await say(intent.text);
  if (first(turns).previewed) {
    for (let i = 0; i < MAX_CONFIRMATIONS && !turns.at(-1)?.orders; i++) await say("yes");
  }
  // An unavailable model says nothing about the agent, so the intent is left for the next run.
  if (total.failure?.startsWith("LLM_")) return { unavailable: total.failure };
  return {
    id: intent.id,
    text: intent.text,
    model: modelIds().join(" then "),
    ...judge(intent, turns),
    toolCalls: total.toolCalls.length,
    modelRequests: total.modelRequests,
    inputTokens: total.inputTokens,
    outputTokens: total.outputTokens,
    latencyMs: Math.round(latencyMs),
    turns,
  };
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1] ?? 0;

function report(results: Result[]) {
  const passed = results.filter((r) => r.passed).length;
  const input = results.reduce((s, r) => s + r.inputTokens, 0);
  const output = results.reduce((s, r) => s + r.outputTokens, 0);
  const [inPrice, outPrice] = [Number(process.env.LLM_PRICE_INPUT), Number(process.env.LLM_PRICE_OUTPUT)];
  const list =
    inPrice > 0 && outPrice > 0
      ? `$${((input * inPrice + output * outPrice) / 1e6).toFixed(4)}`
      : "set LLM_PRICE_INPUT and LLM_PRICE_OUTPUT";
  const rows: [string, string][] = [
    ["Model", first(results).model],
    ["Intents run", String(results.length)],
    ["Task success", `${passed}/${results.length} (${Math.round((100 * passed) / results.length)}%)`],
    ["Constraint violations", String(results.reduce((s, r) => s + r.violations.length, 0))],
    ["Average tool calls", mean(results.map((r) => r.toolCalls)).toFixed(1)],
    ["Average model requests", mean(results.map((r) => r.modelRequests)).toFixed(1)],
    ["Latency of the first reply, average", `${(mean(results.map((r) => r.latencyMs)) / 1000).toFixed(1)} s`],
    ["Latency of the first reply, p95", `${(p95(results.map((r) => r.latencyMs)) / 1000).toFixed(1)} s`],
    ["Tokens in / out", `${input} / ${output}`],
    ["Actual cost (free tier)", "$0"],
    ["Same tokens at paid list price", list],
  ];
  if (usesMock()) console.log("\nMOCK MODEL: this checks the eval script only. It is not a result for Genie.");
  console.log(`\n| Metric | Value |\n|---|---|\n${rows.map(([k, v]) => `| ${k} | ${v} |`).join("\n")}\n`);
  for (const r of results.filter((x) => !x.passed))
    console.log(
      `FAIL #${r.id} "${r.text}": ${[...r.failures, ...r.violations].join("; ")}\n     Genie: ${first(r.turns).reply.slice(0, 200)}`,
    );
}

const db = await connectAndMigrate();
const chosen = choose();
const saved: Result[] = !flags.fresh && existsSync(outFile) ? JSON.parse(readFileSync(outFile, "utf8")) : [];
const todo = chosen.filter((i) => !saved.some((r) => r.id === i.id));

const estimate = todo.length * REQUESTS_PER_INTENT;
const [usedRow] = await db
  .select()
  .from(rateLimits)
  .where(eq(rateLimits.key, dayKey(first(modelIds()))));
const left = limits().perDay - LIVE_RESERVE - (usedRow?.count ?? 0);
console.log(
  `Model: ${modelIds().join(" then ")}. ${todo.length} intents to run, ${chosen.length - todo.length} already saved in ${outFile}.`,
);
console.log(
  `Estimated requests: about ${estimate} (at most ${todo.length * 6}). Left today for evals: ${left}, after keeping ${LIVE_RESERVE} for the live app.`,
);
if (todo.length && !usesMock() && !flags.yes) {
  console.log("Nothing was run. Add --yes to start.");
  process.exit(0);
}

mkdirSync("evals/results", { recursive: true });
for (const intent of todo) {
  const result = await runIntent(db, intent);
  if ("unavailable" in result) {
    console.log(`SKIP #${intent.id}: ${result.unavailable}. Run the same command again to retry it.`);
    if (result.unavailable === "LLM_OVERLOADED") continue;
    break;
  }
  saved.push(result);
  writeFileSync(outFile, JSON.stringify(saved, null, 1));
  console.log(
    `${result.passed ? "PASS" : "FAIL"} #${result.id} ${(result.latencyMs / 1000).toFixed(1)} s, ${result.toolCalls} tools  ${result.text}`,
  );
}
const finished = saved.filter((r) => chosen.some((i) => i.id === r.id));
if (finished.length) report(finished);
process.exit(0);
