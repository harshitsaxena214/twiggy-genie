import { getDb } from "@/lib/db/client";
import { handle, requireUser } from "@/lib/http";
import { getOrder } from "@/lib/orders";

export const maxDuration = 60;
const POLL_MS = 2_000;
const STREAM_MS = 50_000;
const FINAL = new Set(["DELIVERED", "CANCELLED"]);

/** Pushes each status change to the browser. EventSource reconnects by itself when a stream ends early. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await getDb();
  let userId: string;
  try {
    userId = await requireUser(db, request);
    await getOrder(db, userId, id);
  } catch (error) {
    return handle(async () => {
      throw error;
    });
  }
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const end = Date.now() + STREAM_MS;
      let previous = "";
      try {
        while (Date.now() < end && !request.signal.aborted) {
          const order = await getOrder(db, userId, id);
          if (order.status !== previous) {
            previous = order.status;
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ status: order.status, can_cancel: order.can_cancel })}\n\n`),
            );
          }
          if (FINAL.has(order.status)) break;
          await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        }
        controller.close();
      } catch {
        // The browser closed the connection.
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform" },
  });
}
