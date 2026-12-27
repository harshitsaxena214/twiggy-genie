import type { LanguageModelV4 } from "@ai-sdk/provider";
import type { Client } from "@modelcontextprotocol/client";
import {
  convertToModelMessages,
  createUIMessageStream,
  dynamicTool,
  generateId,
  isStepCount,
  jsonSchema,
  streamText,
  type ToolSet,
  toUIMessageStream,
  type UIMessage,
  type UIMessageStreamWriter,
} from "ai";
import type { Db } from "../db/client";
import { AppError } from "../errors";
import { callMcp, type ToolReply } from "../mcp/connect";
import { loadChat, saveChat } from "./chat-store";
import { compact } from "./compact";
import { buildInstructions } from "./context";
import { overloaded, readRetryable } from "./quota";
import { placedText, previewText, secondYesText } from "./replies";
import {
  afterTool,
  beforeTool,
  hear,
  isMissingPlace,
  missingPlaceRefusal,
  type PendingOrder,
  readyToPlace,
} from "./state";
import { isHinglish } from "./understand";

export const MAX_STEPS = 6;
export const TURN_TIMEOUT_MS = 55_000;
const HISTORY_MESSAGES = 12;

export interface TurnMetrics {
  modelRequests: number;
  toolCalls: string[];
  inputTokens: number;
  outputTokens: number;
  waitedMs: number;
  /** Error code when the turn could not finish. */
  failure: string | null;
}
export interface TurnOptions {
  db: Db;
  userId: string;
  text: string;
  connect: () => Promise<Client>;
  /** A function, so a missing key or used-up quota cannot stop a confirmed order. */
  model: (onWait: (ms: number) => void) => LanguageModelV4;
  timeoutMs?: number;
  onDone?: (metrics: TurnMetrics) => void;
}

const textOnly = (m: UIMessage): UIMessage => ({ ...m, parts: m.parts.filter((p) => p.type === "text") });

/** Old turns keep only their text. The newest reply keeps its tool results, so "the second one" still works. */
function trimHistory(messages: UIMessage[]): UIMessage[] {
  const recent = messages.slice(-HISTORY_MESSAGES);
  const newest = recent.findLastIndex((m) => m.role === "assistant");
  return recent.map((m, i) => (i === newest ? m : textOnly(m))).filter((m) => m.parts.length);
}

function failureText(error: unknown): string {
  if (error instanceof AppError) return `${error.message} ${error.nextStep}`;
  console.error(error);
  if (error instanceof Error && /timeout|abort/i.test(error.name))
    return "That took too long, so I stopped. Your cart is safe. Please try again.";
  return "I had a problem reaching the AI model. Your cart is safe, and you can still order from the cart panel.";
}

export function runTurn({ db, userId, text, connect, model, timeoutMs = TURN_TIMEOUT_MS, onDone }: TurnOptions) {
  const metrics: TurnMetrics = {
    modelRequests: 0,
    toolCalls: [],
    inputTokens: 0,
    outputTokens: 0,
    waitedMs: 0,
    failure: null,
  };
  const explain = (cause: unknown) => {
    const error = readRetryable(cause) ? overloaded() : cause;
    metrics.failure = error instanceof AppError ? error.code : "TURN_FAILED";
    // The request that failed may have been a change, so a later "yes" must not place the old preview.
    if (state) state = { ...state, pending: null };
    return failureText(error);
  };
  const hinglish = isHinglish(text);
  const userMessage: UIMessage = { id: generateId(), role: "user", parts: [{ type: "text", text }] };
  let history: UIMessage[] = [];
  let state!: Awaited<ReturnType<typeof loadChat>>["state"];

  return createUIMessageStream({
    execute: async ({ writer }) => {
      const chat = await loadChat(db, userId);
      history = [...chat.messages, userMessage];
      const heard = hear(chat.state, text);
      state = heard.state;
      const say = (message: string) => {
        const id = generateId();
        writer.write({ type: "text-start", id });
        writer.write({ type: "text-delta", id, delta: message });
        writer.write({ type: "text-end", id });
      };
      writer.write({ type: "start", messageId: generateId() });

      let client: Client | undefined;
      try {
        if (heard.confirms && state.pending && !readyToPlace(state.pending)) {
          say(secondYesText(state.pending, hinglish));
          return;
        }
        const mcp = await connect().catch(connect);
        client = mcp;
        const callTool = async (name: string, args: Record<string, unknown>): Promise<ToolReply> => {
          metrics.toolCalls.push(name);
          const reply = await callMcp(mcp, name, args);
          state = afterTool(state, name, reply);
          return reply;
        };
        if (heard.confirms && state.pending) await placeConfirmed(state.pending, callTool, writer, say);
        else await askModel(mcp, callTool, writer, say);
      } catch (error) {
        say(explain(error));
      } finally {
        await client?.close().catch(() => undefined);
        writer.write({ type: "finish" });
      }
    },
    onEnd: async ({ responseMessage }) => {
      if (state) await saveChat(db, userId, [...history, responseMessage], state);
      onDone?.(metrics);
    },
  });

  type CallTool = (name: string, args: Record<string, unknown>) => Promise<ToolReply>;
  type Say = (message: string) => void;

  /** A tool call made by code instead of the model. It shows in the trace like any other. */
  async function callFromCode(
    callTool: CallTool,
    writer: UIMessageStreamWriter,
    toolName: string,
    input: Record<string, unknown>,
  ) {
    const toolCallId = generateId();
    writer.write({ type: "tool-input-available", toolCallId, toolName, input, dynamic: true });
    const reply = await callTool(toolName, input);
    writer.write({ type: "tool-output-available", toolCallId, output: reply.data, dynamic: true });
    return reply;
  }

  /** The user said yes to a preview from an earlier turn, so code places the order. No model is involved. */
  async function placeConfirmed(pending: PendingOrder, callTool: CallTool, writer: UIMessageStreamWriter, say: Say) {
    const traced = (name: string, input: Record<string, unknown>) => callFromCode(callTool, writer, name, input);
    const placed = await traced("place_order", {
      confirmation_id: pending.confirmationId,
      confirm_high_value: pending.needsSecondYes,
      confirm_over_budget: pending.overBudget,
    });
    if (placed.ok) return say(placedText(placed, hinglish));
    state = { ...state, pending: null };
    if (placed.data.code === "CONFIRMATION_USED")
      return say("That order was already placed, so I did not order again.");
    // Expired or changed since the preview: show a fresh one and wait for a new yes.
    say(`${placed.data.message} Here is the updated order.`);
    const fresh = await traced("preview_order", {
      ...(state.maxTotal === null ? {} : { max_total: state.maxTotal }),
      ...(state.avoid.length ? { avoid_allergens: state.avoid } : {}),
    });
    say(fresh.ok ? previewText(fresh.data, hinglish) : `${fresh.data.message}`);
  }

  async function askModel(client: Client, callTool: CallTool, writer: UIMessageStreamWriter, say: Say) {
    let preview: Record<string, unknown> | null = null;
    let cartChanged = false;
    let namedPlaceIsMissing = false;
    // The model may ask for several tools at once. They run in order, so a preview always sees the finished cart.
    let queue: Promise<unknown> = Promise.resolve();
    const inOrder = <T>(work: () => Promise<T>): Promise<T> => {
      const next = queue.then(work, work);
      queue = next;
      return next;
    };

    const { tools: offered } = await client.listTools();
    const tools: ToolSet = Object.fromEntries(
      offered
        .filter((t) => t.name !== "place_order")
        .map((t) => [
          t.name,
          dynamicTool({
            description: t.description,
            inputSchema: jsonSchema(t.inputSchema as Parameters<typeof jsonSchema>[0]),
            execute: (input) =>
              inOrder(async () => {
                const checked = beforeTool(state, text, t.name, (input ?? {}) as Record<string, unknown>);
                if ("refusal" in checked) return checked.refusal;
                if (t.name === "add_to_cart" && namedPlaceIsMissing) return missingPlaceRefusal;
                const reply = await callTool(t.name, checked.args);
                if (t.name === "search_restaurants" && isMissingPlace(text, checked.args, reply))
                  namedPlaceIsMissing = true;
                if (reply.ok) {
                  if (t.name === "preview_order") preview = reply.data;
                  else if (t.name === "add_to_cart" || t.name === "update_cart_item") {
                    preview = null;
                    cartChanged = true;
                  }
                }
                return reply.ok ? compact(t.name, reply.data) : reply.data;
              }),
          }),
        ]),
    );

    const result = streamText({
      model: model((ms) => {
        metrics.waitedMs += ms;
      }),
      instructions: await buildInstructions(db, userId, state, hinglish),
      messages: await convertToModelMessages(trimHistory(history), { ignoreIncompleteToolCalls: true }),
      tools,
      stopWhen: [isStepCount(MAX_STEPS), () => preview !== null],
      temperature: 0.2,
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(timeoutMs),
      onStepEnd: ({ usage }) => {
        metrics.modelRequests++;
        metrics.inputTokens += usage.inputTokens ?? 0;
        metrics.outputTokens += usage.outputTokens ?? 0;
      },
      onError: () => undefined,
    });

    let spoke = false;
    let failure: unknown;
    const chunks = toUIMessageStream({
      stream: result.stream,
      sendStart: false,
      sendFinish: false,
      sendReasoning: false,
      onError: (error) => {
        failure = error;
        return "error";
      },
    });
    for await (const chunk of chunks) {
      if (chunk.type === "error") continue;
      if (chunk.type === "text-delta" && chunk.delta.trim()) spoke = true;
      writer.write(chunk);
    }
    if (!preview && !failure && !spoke && cartChanged) {
      const checked = beforeTool(state, text, "preview_order", {});
      const reply = await callFromCode(callTool, writer, "preview_order", "args" in checked ? checked.args : {});
      if (!reply.ok) return say(`${reply.data.message}`);
      preview = reply.data;
    }
    if (preview) say(previewText(preview, hinglish));
    else if (failure) say(explain(failure));
    else if (!spoke) say("I could not finish that. Could you say it in another way?");
  }
}
