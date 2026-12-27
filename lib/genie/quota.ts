import { createGoogle } from "@ai-sdk/google";
import type { LanguageModelV4, LanguageModelV4CallOptions, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { APICallError, wrapLanguageModel } from "ai";
import type { Db } from "../db/client";
import { AppError } from "../errors";
import { first } from "../first";
import { takeSlot } from "../rate-limit";
import { mockModel } from "./mock-model";

const MINUTE = 60;
const DAY = 86_400;
const OVERLOAD_RETRY_MS = 2_000;

const setting = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};
export const limits = () => ({ perMinute: setting("LLM_MAX_RPM", 14), perDay: setting("LLM_MAX_RPD", 500) });

/** Google resets daily limits at midnight Pacific time. */
export const quotaDay = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(now);
export const dayKey = (modelId: string) => `llm-day:${modelId}:${quotaDay()}`;

/** Reads errors worth waiting for: a used-up quota (429), or a server or network problem that may pass. */
export function readRetryable(error: unknown): { daily: boolean; overloaded: boolean; retryMs: number } | null {
  const { statusCode, code, data } = (error ?? {}) as { statusCode?: number; code?: unknown; data?: unknown };
  const status = statusCode ?? code;
  const isServerError = typeof status === "number" && status >= 500;
  const isNetworkError = APICallError.isInstance(error) && error.isRetryable && status === undefined;
  if (isServerError || isNetworkError) return { daily: false, overloaded: true, retryMs: OVERLOAD_RETRY_MS };
  if (status !== 429) return null;
  const response = APICallError.isInstance(error) ? error : undefined;
  const body = response?.responseBody ?? JSON.stringify(data ?? "");
  const seconds = Number(
    /"retryDelay":\s*"([\d.]+)s"/.exec(body)?.[1] ?? response?.responseHeaders?.["retry-after"] ?? 10,
  );
  return { daily: /PerDay/i.test(body), overloaded: false, retryMs: Math.ceil(seconds * 1000) };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const dailyLimit = () =>
  new AppError(
    "LLM_DAILY_LIMIT",
    "The free AI quota for today is used up.",
    "Use the cart panel, or try again after 1:30 PM IST.",
    429,
  );
const busy = () => new AppError("LLM_BUSY", "Too many AI requests at once.", "Try again in a minute.", 429);

export const overloaded = () =>
  new AppError("LLM_OVERLOADED", "The AI model is overloaded right now.", "Try again in a moment.", 503);

/** Gemini can report an error inside a stream that opened normally, so hold it back until real output arrives. */
async function openStream(model: LanguageModelV4, params: LanguageModelV4CallOptions) {
  const result = await model.doStream(params);
  const reader = result.stream.getReader();
  const held: LanguageModelV4StreamPart[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value.type === "error") {
      await reader.cancel().catch(() => undefined);
      throw value.error;
    }
    held.push(value);
    if (value.type === "text-delta" || value.type === "tool-call" || value.type === "finish") break;
  }
  const stream = new ReadableStream<LanguageModelV4StreamPart>({
    start: (controller) => {
      for (const part of held) controller.enqueue(part);
    },
    pull: async (controller) => {
      const { done, value } = await reader.read();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    cancel: (cause) => reader.cancel(cause),
  });
  return { ...result, stream };
}

export interface QuotaOptions {
  /** How long one request may wait for a free slot. */
  maxWaitMs: number;
  /** Requests per day that this caller must leave for others. */
  reserve?: number;
  /** Told about time spent waiting for the free tier, so evals can leave it out of latency. */
  onWait?: (ms: number) => void;
}

/** Every model request, from chat and evals alike, passes through this one limiter. */
export function withQuota(
  db: Db,
  models: LanguageModelV4[],
  { maxWaitMs, reserve = 0, onWait }: QuotaOptions,
): LanguageModelV4 {
  const pause = async (ms: number) => {
    onWait?.(ms);
    await sleep(ms);
  };
  /** Calls one model until it answers. Returns the reason if it cannot answer within the wait limit. */
  const tryModel = async <T>(model: LanguageModelV4, call: (model: LanguageModelV4) => PromiseLike<T>) => {
    const { perMinute, perDay } = limits();
    const deadline = Date.now() + maxWaitMs;
    for (let backoff = 1; ; ) {
      const wait = await takeSlot(db, `llm-minute:${model.modelId}`, perMinute, MINUTE);
      if (wait !== null) {
        if (Date.now() + wait > deadline) return { unavailable: busy() };
        await pause(wait + 50);
        continue;
      }
      if ((await takeSlot(db, dayKey(model.modelId), perDay - reserve, DAY)) !== null)
        return { unavailable: dailyLimit() };
      try {
        return { answer: await call(model) };
      } catch (error) {
        const retry = readRetryable(error);
        if (!retry) throw error;
        if (retry.daily) return { unavailable: dailyLimit() };
        const delay = retry.retryMs * backoff;
        if (Date.now() + delay > deadline) return { unavailable: retry.overloaded ? overloaded() : busy() };
        await pause(delay);
        backoff *= 2;
      }
    }
  };
  const send = async <T>(call: (model: LanguageModelV4) => PromiseLike<T>): Promise<T> => {
    let reason = dailyLimit();
    for (const model of models) {
      const result = await tryModel(model, call);
      if ("answer" in result) return result.answer as T;
      reason = result.unavailable;
    }
    throw reason;
  };
  return wrapLanguageModel({
    model: first(models),
    middleware: {
      specificationVersion: "v4",
      wrapGenerate: ({ params }) => send((m) => m.doGenerate(params)),
      wrapStream: ({ params }) => send((m) => openStream(m, params)),
    },
  }) as LanguageModelV4;
}

export const usesMock = () => process.env.GENIE_MOCK === "1" && !process.env.VERCEL;

export function modelIds(): string[] {
  if (usesMock()) return ["mock"];
  return [process.env.GEMINI_MODEL || "gemini-3.5-flash-lite", process.env.GEMINI_FALLBACK_MODEL].filter(
    (id): id is string => Boolean(id),
  );
}

export function genieModel(db: Db, options: QuotaOptions): LanguageModelV4 {
  if (usesMock()) return mockModel();
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey)
    throw new AppError(
      "LLM_NOT_CONFIGURED",
      "Genie's AI model is not set up yet.",
      "Set GEMINI_API_KEY. The cart panel still works.",
      503,
    );
  const google = createGoogle({ apiKey });
  return withQuota(
    db,
    modelIds().map((id) => google(id) as LanguageModelV4),
    options,
  );
}
