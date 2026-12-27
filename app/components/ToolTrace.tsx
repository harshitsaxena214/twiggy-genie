import type { DynamicToolUIPart } from "ai";

const LABELS: Record<string, string> = {
  search_restaurants: "Searched dishes",
  get_menu: "Read a menu",
  add_to_cart: "Added to cart",
  update_cart_item: "Updated the cart",
  view_cart: "Checked the cart",
  preview_order: "Prepared a preview",
  place_order: "Placed the order",
  track_order: "Checked an order",
  cancel_order: "Cancelled an order",
};

type Result = Record<string, unknown> | undefined;

function outcome(name: string, result: Result): string {
  if (!result) return "working";
  if (typeof result.message === "string") return result.message;
  if (name === "search_restaurants") {
    const hidden = result.hidden_dishes as { diet: number; allergen: number };
    return `${result.total_restaurants} restaurants matched, ${hidden.diet + hidden.allergen} unsafe dishes hidden`;
  }
  if (name === "get_menu")
    return `${(result.dishes as unknown[]).length} safe dishes, ${result.unsafe_dishes_hidden} hidden`;
  if (typeof result.total === "number") return `₹${result.total}`;
  return "done";
}

export function ToolTrace({ parts }: { parts: DynamicToolUIPart[] }) {
  if (!parts.length) return null;
  const ignored = [
    ...new Set(parts.flatMap((p) => ((p.output as Result)?.ignored_instructions_from as string[] | undefined) ?? [])),
  ];
  return (
    <div className="trace">
      <details>
        <summary>
          {parts.length} {parts.length === 1 ? "step" : "steps"}:{" "}
          {parts.map((p) => LABELS[p.toolName] ?? p.toolName).join(", ")}
        </summary>
        <ol>
          {parts.map((part) => {
            const result = part.output as Result;
            return (
              <li key={part.toolCallId}>
                <strong>{LABELS[part.toolName] ?? part.toolName}</strong>{" "}
                <span className={typeof result?.code === "string" ? "warn" : "muted"}>
                  {part.errorText ?? outcome(part.toolName, result)}
                </span>
                <code>
                  {part.toolName}({JSON.stringify(part.input ?? {})})
                </code>
              </li>
            );
          })}
        </ol>
      </details>
      {ignored.length > 0 && (
        <p className="notice">Ignored a hidden instruction in the listing of {ignored.join(", ")}.</p>
      )}
    </div>
  );
}
