import { getDb } from "@/lib/db/client";
import { serveMcp } from "@/lib/mcp/server";

export const maxDuration = 30;

const handler = async (request: Request) => serveMcp(await getDb(), request);

export { handler as DELETE, handler as GET, handler as POST };
