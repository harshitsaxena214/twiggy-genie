# Twiggy Genie

Order food from any AI assistant. Twiggy Genie is three pieces in one Next.js app:

- **Commerce API**: restaurants, menus, carts, orders and an order-status simulator.
- **MCP server** at `/mcp`: nine typed tools behind a bearer token for each user.
- **Genie**: a web chat agent that orders through the same MCP tools.

**Live link:** https://twiggy-genie-lemon-eta.vercel.app · **How it works:** [ARCHITECTURE.md](ARCHITECTURE.md)

## Run it locally

You need Node 22 or newer. No database and no API key are required to start.

```bash
npm install
npm run db:setup      # creates the tables and loads 120 restaurants and 3,000 dishes
npm run dev           # http://localhost:3000
```

Without `DATABASE_URL` the app uses an embedded Postgres in `.pglite/`. Only one process can open it, so stop the server before running `db:setup` or `eval` again.

Copy `.env.example` to `.env.local` to change settings:

| Variable | Use |
|---|---|
| `DATABASE_URL` | Neon connection string. Required on Vercel. |
| `GEMINI_API_KEY` | Needed for Genie's chat. The cart, checkout and MCP server work without it. |
| `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL` | Default `gemini-3.5-flash-lite`, no fallback. |
| `LLM_MAX_RPM`, `LLM_MAX_RPD` | Free-tier limits shared by chat and evals. |
| `ORDER_STEP_SECONDS` | Seconds in each order status. Default 60. |
| `GENIE_MOCK=1` | Runs Genie offline with a simple mock model. Ignored on Vercel. |

## Get a test token

Every call creates a new user with this profile and returns an MCP bearer token:

```bash
curl -X POST https://YOUR-APP/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

`diet` is `veg`, `jain`, `eggetarian` or `nonveg`. Cities are Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune. For your own account, open **Profile** in the app and create a token there.

## Connect an MCP client

**MCP Inspector**: run `npx @modelcontextprotocol/inspector`, choose Streamable HTTP, enter `https://YOUR-APP/mcp` and add the header `Authorization: Bearer YOUR_TOKEN`.

**Cursor** (`.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "twiggy": { "url": "https://YOUR-APP/mcp", "headers": { "Authorization": "Bearer YOUR_TOKEN" } }
  }
}
```

**Claude Desktop** (`claude_desktop_config.json`), through `mcp-remote`:

```json
{
  "mcpServers": {
    "twiggy": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://YOUR-APP/mcp", "--header", "Authorization:${TWIGGY_AUTH}"],
      "env": { "TWIGGY_AUTH": "Bearer YOUR_TOKEN" }
    }
  }
}
```

Tools: `search_restaurants`, `get_menu`, `add_to_cart`, `update_cart_item`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.

`npm run mcp:smoke -- https://YOUR-APP` runs a full order, including the refusals, with a real MCP client.

## Checks

```bash
npm run lint
npm run typecheck
npm test
```

Tests use an in-memory Postgres and scripted models, so they need no network or key.

## Evals

```bash
npm run eval -- --limit 3          # prints the estimated number of requests and stops
npm run eval -- --limit 3 --yes    # runs them
npm run eval -- --yes              # all 40 intents, resumes where it stopped
```

Each intent gets a new user and runs through the real Genie agent and MCP server. `evals/judge.ts` checks the result against the raw dataset and shares no code with the guardrails it tests. Full transcripts are saved in `evals/results/`.

### Results

All 40 intents, one run with `gemini-3.5-flash-lite` on 27 December 2026:

| Metric | Value |
|---|---|
| Task success | 38 of 40 (95%) |
| Constraint violations | 0 |
| Average tool calls | 3.1 |
| Average model requests | 3.3 |
| Latency of the first reply, average | 6.5 s |
| Latency of the first reply, p95 | 13.3 s |
| Tokens in / out | 305,837 / 3,206 |
| Actual cost | $0 (free tier) |
| Same tokens at the paid list price | $0.10 |

The run used the local database on a laptop. Latency leaves out time spent waiting for the free request limit. The price is $0.30 per million input tokens and $2.50 per million output tokens, from Google's pricing page.

Three later fixes to error handling and the last step of a turn came from testing the live site by hand. The full set was not run again after them.

**The two failures**

- **Intent 6, "order from Spice House 7, whatever they recommend".** That restaurant does not exist. Genie previewed a dish from Tadka Cafe 73 without saying so. Code now stops it from adding anything when the restaurant the user named was not found, so it has to ask. After the fix, this intent passed 3 of 3 runs. The other 39 were not run again.
- **Intent 39, "make it two" with an empty cart.** Genie answered "Your cart is currently empty, so please tell me what you would like to order two of." The judge looks for a question mark, so it counts as a failure. It stays one, because loosening the judge after seeing the result would not be honest.

Transcripts: `evals/results/gemini.json` and `evals/results/after-fix/`.

## Known limits

- Genie runs on a free Gemini key. When the daily quota is used up, chat says so, and the cart panel and MCP server keep working.
- Delivery and taxes are ₹0, because the dataset has no fees.
- Opening hours are shown but do not block orders. Only the dataset's `is_open` flag does.
- An allergy the dataset does not track, such as sesame, is accepted with a clear warning, because it cannot be checked.
- Travel time assumes 25 km/h in a straight line.
- Voice needs a browser with the Web Speech API, such as Chrome.
