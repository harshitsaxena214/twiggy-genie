# Architecture

```mermaid
flowchart LR
  Browser["Genie web app"] -->|"text only"| Chat["/api/chat<br/>lib/genie/turn.ts"]
  Browser -->|"cart panel, no AI"| Rest["REST routes"]
  Chat --> Model["Gemini"]
  Chat -->|"MCP client, user token"| Mcp["/mcp<br/>lib/mcp/server.ts"]
  Client["Claude, Cursor, Inspector"] -->|"bearer token"| Mcp
  Mcp --> Core["cart, catalogue, checkout, orders"]
  Rest --> Core
  Core --> Rules["lib/guardrails.ts"]
  Core --> Db[("Postgres")]
```

Every path to an order goes through the same functions in `lib/`. The web panel, Genie and outside assistants cannot get different rules.

## Data model

| Table | Holds |
|---|---|
| `users`, `profiles` | Login, address, location, diet, allergens, budget |
| `api_tokens` | SHA-256 hashes of web sessions and MCP tokens, with an expiry |
| `restaurants`, `dishes` | The dataset |
| `carts`, `cart_items` | One cart per user, one restaurant per cart |
| `confirmations` | Preview fingerprint, total, expiry, time used |
| `orders`, `order_items` | Orders, with names and prices copied at purchase |
| `chats` | Conversation and pending-order state, kept by the server |
| `rate_limits` | Request counters, including the daily Gemini quota |

Money is stored in whole paise. The user id always comes from the token or session. No tool or route accepts one.

## Search and delivery time

ETA = preparation time + straight-line distance at 25 km/h, rounded up (`lib/eta.ts`). Search covers the user's city, removes unsafe dishes, and reports how many were hidden by diet or allergy.

## Order confirmation

1. `preview_order` checks the cart and saves a confirmation: a random id, the total, and a hash of the items, prices, address, diet, allergens and budget. It lasts 10 minutes and replaces older ones.
2. The user sees the preview and says yes.
3. `place_order` locks the cart, runs every safety check again and compares the hash. It then marks the id as used and creates the order in the same transaction.

The id lives in code because a model can misread a message, invent a yes or follow hidden text. The server refuses a missing, invented, expired, reused or outdated id whatever the model says. Above ₹2,000 it also needs `confirm_high_value`, and above the user's budget `confirm_over_budget`.

Order status is calculated from the time since the order was placed, so there is no background worker that can stop.

## Guardrail layers

1. **Dish rules** (`lib/guardrails.ts`) run on add, update, preview and place. They use the listed allergens and the dish name, because the dataset has no fish tag but does have "Fish Fry". Nothing can override them.
2. **Confirmation** (`lib/checkout.ts`), described above.
3. **Genie's own state** (`lib/genie/state.ts`). The model never receives `place_order`. A limit or allergy stated in chat is added to tool calls by code.
4. **Restaurant text.** Instruction-like sentences are removed from descriptions, and Genie's model never receives descriptions at all. Layers 1 to 3 hold even if a sentence gets through.

## Ask or act

- **Yes to a preview**: `isClearYes` accepts only messages made entirely of agreeing words. Code then places the order without calling the model. "Yes but make it two" goes to the model, and a new preview is needed.
- **Above ₹2,000**: two separate yeses.
- **Missing detail that changes the order**, such as "something nice", or "make it two" with an empty cart: Genie asks one short question.
- **Everything else**: Genie acts and shows a preview. A wrong guess costs one message, because nothing is ordered before the yes.

The first two rules are code. The last two are instructions to the model, and the evals measure them.

## Working within a free model quota

All Gemini requests pass one limiter (`lib/genie/quota.ts`). It counts requests per minute and per day in the database, waits as long as Google asks after a 429, and can switch to a second model when the first reaches its daily limit. Evals leave 150 requests a day for the live app. A turn stops after six model requests, or as soon as a preview is ready.

## Trade-offs

| Choice | Gain | Cost |
|---|---|---|
| One Next.js app | One deployment, shared types | API and web scale together |
| Genie calls `/mcp` over HTTP | It uses exactly what outside clients use | One extra network hop |
| Fixed wording for previews | Always complete and correct | Less natural than model text |
| Strict yes detection | No accidental orders | An unusual yes needs repeating |
| Allergens also read from dish names | Catches gaps in the data | Can hide a safe dish with a misleading name |
| Search loads a city's matching dishes and filters in code | One set of safety rules | Would need SQL filters for a much larger menu |
