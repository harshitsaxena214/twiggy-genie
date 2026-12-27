import type { DynamicToolUIPart, UIMessage } from "ai";
import type { Order, Preview } from "./api";
import { OrderCard } from "./OrderCard";
import { PreviewCard } from "./PreviewCard";
import { ToolTrace } from "./ToolTrace";

export const messageText = (message: UIMessage) =>
  message.parts
    .map((p) => (p.type === "text" ? p.text : ""))
    .filter(Boolean)
    .join("\n");

function lastResult<T>(parts: DynamicToolUIPart[], name: string, key: string): T | undefined {
  const outputs = parts
    .filter((p) => p.toolName === name && p.state === "output-available")
    .map((p) => p.output as Record<string, unknown>);
  return outputs.findLast((o) => key in o) as T | undefined;
}

export function MessageView({ message, onConfirm }: { message: UIMessage; onConfirm?: () => void }) {
  if (message.role === "user") return <div className="message user">{messageText(message)}</div>;
  const tools = message.parts.filter((p): p is DynamicToolUIPart => p.type === "dynamic-tool");
  const preview = lastResult<Preview>(tools, "preview_order", "confirmation_id");
  const order = lastResult<Order>(tools, "place_order", "order_id");
  return (
    <div className="message genie">
      <ToolTrace parts={tools} />
      {messageText(message) && <p className="text">{messageText(message)}</p>}
      {preview && (
        <PreviewCard preview={preview}>
          {onConfirm && (
            <button type="button" className="primary" onClick={onConfirm}>
              Yes, place the order
            </button>
          )}
        </PreviewCard>
      )}
      {order && <OrderCard order={order} />}
    </div>
  );
}
