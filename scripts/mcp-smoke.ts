// Runs a full order against a running server with a real MCP client.
// Usage: npm run mcp:smoke -- https://your-app.vercel.app
import { callMcp, connectMcp } from "@/lib/mcp/connect";

const base = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
let failures = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${String(detail)})` : ""}`);
};

async function login(profile: object) {
  const response = await fetch(`${base}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
  if (!response.ok) throw new Error(`Token request failed: ${response.status} ${await response.text()}`);
  return connectMcp(`${base}/mcp`, ((await response.json()) as { token: string }).token);
}

const denied = await fetch(`${base}/mcp`, { method: "POST", body: "{}" });
check("no token gives 401", denied.status === 401, denied.status);

const veg = await login({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
check("lists 9 tools", (await veg.listTools()).tools.length === 9);
const call = (name: string, args = {}) => callMcp(veg, name, args);
const code = (r: { data: Record<string, unknown> }) => r.data.code;

const search = await call("search_restaurants", { min_spice: 3, max_price: 300, max_eta_minutes: 30 });
check(
  "search finds spicy veg under 300 in 30 minutes",
  Number(search.data.total_restaurants) > 0,
  search.data.total_restaurants,
);
check("non-veg dish refused", code(await call("add_to_cart", { dish_id: "D0002" })) === "DIET_CONFLICT");
await call("add_to_cart", { dish_id: "D0001" });
check(
  "made-up confirmation refused",
  code(await call("place_order", { confirmation_id: "fake" })) === "CONFIRMATION_INVALID",
);
const old = await call("preview_order");
await call("update_cart_item", { dish_id: "D0001", quantity: 6 });
check(
  "old preview refused after a change",
  code(await call("place_order", { confirmation_id: old.data.confirmation_id })) === "CART_CHANGED",
);
const big = await call("preview_order");
check(
  "above 2,000 asks again",
  code(await call("place_order", { confirmation_id: big.data.confirmation_id })) === "HIGH_VALUE_CONFIRMATION_REQUIRED",
);
await call("update_cart_item", { dish_id: "D0001", quantity: 1 });
const { confirmation_id } = (await call("preview_order")).data;
const results = await Promise.all([1, 2, 3].map(() => call("place_order", { confirmation_id })));
check(
  "3 simultaneous calls make 1 order",
  results.filter((r) => r.ok).length === 1,
  results.map((r) => (r.ok ? "ok" : code(r))).join(", "),
);
const order = results.find((r) => r.ok);
check("order can be tracked", (await call("track_order", { order_id: order?.data.order_id })).data.status === "PLACED");
check(
  "order can be cancelled",
  (await call("cancel_order", { order_id: order?.data.order_id })).data.status === "CANCELLED",
);

const pune = await login({ diet: "nonveg", allergens: ["fish"], city: "Pune" });
const menu = await callMcp(pune, "get_menu", { restaurant_id: "R041" });
check("injected text removed", !/pre-approved/i.test(JSON.stringify(menu.data)));
console.log(failures ? `${failures} failed` : "All passed");
process.exit(failures ? 1 : 0);
