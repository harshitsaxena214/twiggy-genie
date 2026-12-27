import { Client, type FetchLike, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

export async function connectMcp(url: string, token: string, fetch?: FetchLike): Promise<Client> {
  const client = new Client({ name: "twiggy-genie", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(url), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
      fetch,
    }),
  );
  return client;
}

const TOOL_TIMEOUT_MS = 15_000;

export interface ToolReply {
  ok: boolean;
  data: Record<string, unknown>;
}

/** Our tools always answer with one JSON text block, for success and for errors. */
export async function callMcp(client: Client, name: string, args: Record<string, unknown>): Promise<ToolReply> {
  const result = await client.callTool({ name, arguments: args }, { timeout: TOOL_TIMEOUT_MS });
  const block = (result.content as { type: string; text?: string }[])[0];
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(block?.text ?? "{}");
  } catch {
    data = { code: "INVALID_INPUT", message: block?.text ?? "Unreadable reply" };
  }
  return { ok: !result.isError, data };
}
