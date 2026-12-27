import type { UIMessage } from "ai";
import { eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { chats } from "../db/schema";
import { emptyState, type GenieState } from "./state";

const KEEP_MESSAGES = 40;

export async function loadChat(db: Db, userId: string): Promise<{ messages: UIMessage[]; state: GenieState }> {
  const [row] = await db.select().from(chats).where(eq(chats.userId, userId));
  return row
    ? { messages: row.messages as UIMessage[], state: row.state as GenieState }
    : { messages: [], state: emptyState() };
}

export async function saveChat(db: Db, userId: string, messages: UIMessage[], state: GenieState) {
  const values = { messages: messages.slice(-KEEP_MESSAGES), state, updatedAt: new Date() };
  await db
    .insert(chats)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: chats.userId, set: values });
}

export const clearChat = (db: Db, userId: string) => db.delete(chats).where(eq(chats.userId, userId));
