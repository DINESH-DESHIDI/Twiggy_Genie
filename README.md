# Twiggy Genie

Twiggy Genie is an AI-assisted food ordering app built for the India AI Open Round 2 (AI Engineer - Build) assessment. It uses the MERN stack (MongoDB, Express, React + Vite, Node.js), an MCP server over Streamable HTTP (`/mcp`), and Gemini (`@google/genai`) function calling.

## What it does

- Uses the original assessment dataset untouched: 120 restaurants (`R001`–`R120`) and 3,000 dishes (`D0001`–`D3000`) across Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, and Pune.
- Provides `POST /api/eval/token`, which creates a fresh isolated user from `{ diet, allergens, city, budget }` and returns `{ "token": "..." }`.
- Exposes all 8 required MCP tools at `/mcp` with Bearer JWT auth:
  - `search_restaurants`
  - `get_menu`
  - `add_to_cart`
  - `view_cart`
  - `preview_order`
  - `place_order`
  - `track_order`
  - `cancel_order`
- Keeps safety rules in backend code instead of trusting prompts alone: diet checks (`veg`, `jain`, `eggetarian`, `nonveg`), normalized allergen blocking, closed-restaurant rejection, expiring single-use confirmation IDs tied to a SHA-256 hash of the cart, and a second approval step for orders over ₹2,000.
- Handles prompt injections in restaurant descriptions by keeping the original text verbatim in MongoDB, flagging suspicious descriptions in tool outputs, and enforcing all rules in the commerce services.
- Answers any payment-related question in chat with the policy that payment will be processed after the delivery.
- Streams tool calls and responses to the React frontend over SSE, alongside a live cart and order tracker.

## Reliability and system design pieces

- **Transactional outbox** (`OutboxEvent` + polling worker) drives the `PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED` lifecycle so transitions survive server restarts.
- **Idempotency keys** (`IdempotencyRecord` with TTL) stop duplicate orders if a request is retried.
- **Optimistic concurrency** (`Cart.version` + cart snapshot hash) rejects stale confirmations if the cart changes after preview.
- **Circuit breaker, timeouts, and retries** protect outbound Gemini and MCP calls.
- **LRU + TTL cache** speeds up repeated restaurant searches and tracks hit/miss counts.
- **Sliding-window rate limiter** guards auth, eval token, and chat routes.
- **Observability & audit logs**: structured JSON logs with `X-Request-Id` and secret redaction, `/health`, `/ready`, `/api/metrics`, and an `AuditLog` collection for guardrail denials.

## Running locally

### 1. Environment variables

Copy `.env.example` to `.env` and fill in your values:

```bash
cp .env.example .env
```

Main variables:
- `MONGODB_URI` — local MongoDB or MongoDB Atlas URI
- `JWT_SECRET` — secret used to sign auth tokens
- `GEMINI_API_KEY` — Gemini API key (stays on the server, never sent to the browser)
- `GEMINI_MODEL` — defaults to `gemini-2.5-flash`

### 2. Install packages and seed the database

```bash
npm --prefix server install
npm --prefix client install
npm --prefix server run seed
```

### 3. Start the backend and frontend

```bash
# Terminal 1 (API + MCP at http://localhost:4000)
npm --prefix server run dev

# Terminal 2 (UI at http://localhost:5173)
npm --prefix client run dev
```

## Tests and evals

Unit and guardrail tests:

```bash
node --test tests/twiggy.test.js
```

End-to-end eval runner (needs the server, MongoDB, and `GEMINI_API_KEY`):

```bash
# 25 intents by default
node evals/run_evals.js

# All 40 intents
node evals/run_evals.js --all
```

## Connecting an external MCP client

For MCP Inspector, Claude Desktop, or Cursor:

- URL: `http://localhost:4000/mcp`
- Transport: Streamable HTTP
- Header: `Authorization: Bearer <token>`

You can mint a quick test token with:

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Hyderabad","budget":500}'
```

## Docs

- [ARCHITECTURE.md](./ARCHITECTURE.md) — system layout, MCP boundary, confirmation flow, and tradeoffs
- [PROJECT_STATUS.md](./PROJECT_STATUS.md) — checklist of what is built and verified
