import { createUIMessageStreamResponse } from "ai";
import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { AppError } from "@/lib/errors";
import { clearChat, loadChat } from "@/lib/genie/chat-store";
import { genieModel } from "@/lib/genie/quota";
import { runTurn } from "@/lib/genie/turn";
import { handle, readBody, requireUser } from "@/lib/http";
import { connectMcp } from "@/lib/mcp/connect";
import { rateLimit } from "@/lib/rate-limit";
import { issueToken } from "@/lib/tokens";

export const maxDuration = 60;
const TURN_TOKEN_MS = 5 * 60_000;
const chatInput = z.object({ text: z.string().trim().min(1).max(1000) });

export const GET = (request: Request) =>
  handle(async (db) => ({ messages: (await loadChat(db, await requireUser(db, request))).messages }));

export const DELETE = (request: Request) =>
  handle(async (db) => {
    await clearChat(db, await requireUser(db, request));
    return { ok: true };
  });

/** Only the new message comes from the browser. History and pending orders are read from the database. */
export async function POST(request: Request) {
  try {
    const db = await getDb();
    const userId = await requireUser(db, request);
    const { text } = await readBody(request, chatInput);
    await rateLimit(db, `chat:${userId}`, 40, 600);
    const mcpUrl = new URL("/mcp", request.url).toString();
    return createUIMessageStreamResponse({
      stream: runTurn({
        db,
        userId,
        text,
        connect: async () => connectMcp(mcpUrl, (await issueToken(db, userId, "mcp", TURN_TOKEN_MS)).token),
        model: () => genieModel(db, { maxWaitMs: 35_000 }),
      }),
    });
  } catch (error) {
    return handle(async () => {
      throw error instanceof AppError ? error : new Error("Chat failed", { cause: error });
    });
  }
}
