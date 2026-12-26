# Architecture Notes

This document walks through how Twiggy Genie is wired together and why the main boundaries exist.

## Overview

```mermaid
flowchart LR
    U[Browser] -->|REST + SSE| FE[React + Vite Client]
    FE -->|Bearer JWT| API[Express Server]
    API --> AUTH[Auth / Eval Token]
    API --> CHAT[Chat Route /api/chat/stream]
    CHAT --> AGENT[Genie Agent - @google/genai]
    AGENT -->|listTools + callTool| MCP[MCP Server /mcp]
    EXT[External MCP Clients] -->|Bearer JWT| MCP
    MCP --> SVC[Commerce Services]
    API --> SVC
    SVC --> DB[(MongoDB)]
    SVC --> CACHE[LRU + TTL Cache]
    SVC --> OUTBOX[Outbox Worker]
    OUTBOX --> DB
```

## How the pieces fit

1. **Commerce services (`server/src/services/`)**
   All restaurant search, menu lookup, cart math, confirmation checks, order placement, cancellation, and delivery updates live here. Both the REST routes and the MCP tool handlers call these same functions so business logic is never duplicated.

2. **MCP server (`server/src/mcp/server.js`)**
   Runs at `/mcp` using stateless `StreamableHTTPServerTransport`. Every request is authenticated via the `Authorization: Bearer <token>` header, and each request gets a server instance bound to that user. It registers the 8 required tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, and `cancel_order`.

3. **Genie agent (`server/src/agent/genieAgent.js`)**
   Genie does not import commerce services for ordering. It connects to `/mcp` over `StreamableHTTPClientTransport`, fetches tool schemas dynamically with `listTools()`, converts them into Gemini function declarations, and runs a bounded loop (max 8 iterations). As tools finish, it emits SSE events (`message_start`, `tool_start`, `tool_result`, `cart_updated`, `order_preview`, `order_status`, `assistant_delta`, `assistant_complete`, `error`).

## Confirmation flow

```mermaid
stateDiagram-v2
    [*] --> PENDING: preview_order
    PENDING --> CONSUMED: place_order
    PENDING --> INVALIDATED: cart updated or new preview
    PENDING --> EXPIRED: TTL passed (300s)
    CONSUMED --> [*]
```

- `preview_order` re-reads the restaurant and dishes from MongoDB, checks open status, diet, allergens, and prices, and stores a random `confirmationId` along with a SHA-256 hash of the cart snapshot.
- If the total is over ₹2,000, the preview is flagged with `requiresHighValueApproval = true`. `place_order` refuses it until the user explicitly approves and a new preview is generated with `high_value_approved = true`.
- `place_order` verifies ownership, status, expiry, cart version, and snapshot hash, then flips the confirmation to `CONSUMED` with a single atomic `findOneAndUpdate`.

## Reliability and safety choices

- **Outbox worker (`orderSimulator.js`)**: Placing an order writes 4 scheduled `OutboxEvent` documents (`ACCEPTED`, `PREPARING`, `OUT_FOR_DELIVERY`, `DELIVERED`). A polling worker claims and processes due events atomically, so delivery tracking keeps moving even if the server restarts.
- **Idempotency (`IdempotencyRecord`)**: Optional `idempotency_key` on `place_order` lets clients retry safely without creating duplicate orders.
- **Caching (`cache.js`)**: Restaurant search results sit in a small in-memory LRU + TTL cache with hit/miss counters. It's cleared automatically when the seed script runs.
- **Resilience (`circuitBreaker.js`)**: Gemini and MCP calls have timeouts, small retries with jitter, and circuit breakers so an upstream issue fails quickly.
- **Prompt injections**: The 8 injected restaurant descriptions in `data/restaurants.json` are seeded as-is. `sanitizeUntrustedDescription()` tags matching descriptions with a warning when returned to the model, and the system prompt tells Genie to treat all tool output as data. More importantly, even if the model ignores the prompt rule, backend checks still block invalid diets, allergens, closed restaurants, unconfirmed orders, and high-value orders without fresh approval.
- **Logs and metrics**: `logger.js` outputs JSON logs and redacts tokens/secrets. `requestId.js` attaches `X-Request-Id` per request. `/health`, `/ready`, and `/api/metrics` expose liveness, DB status, latency percentiles, cache hit rate, and breaker state.
