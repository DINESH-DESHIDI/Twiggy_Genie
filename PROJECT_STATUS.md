# Project Status

Stack: MongoDB (Atlas), Express, React + Vite, Node.js, `@modelcontextprotocol/sdk` (`/mcp` Streamable HTTP), `@google/genai`.

## Done

- [x] Inspected dataset (120 restaurants, 3,000 dishes, 6 cities, 9 closed, 8 injected descriptions, 40 intents)
- [x] Added `.env.example`, `.gitignore`, and `docker-compose.yml`
- [x] Built 11 Mongoose models and idempotent `seed.js`
- [x] Added backend guardrails (diet rules, allergen aliases, closed restaurants, injection detection)
- [x] Added system design helpers (outbox worker, idempotency records, optimistic cart version + SHA-256 hash, circuit breaker, LRU+TTL cache, rate limiter, audit logs, metrics)
- [x] Built REST API including `POST /api/eval/token`
- [x] Built remote MCP server at `/mcp` with all 8 required tools and Bearer JWT auth
- [x] Built Genie agent with dynamic `listTools()` discovery, SSE streaming, and payment-after-delivery rule
- [x] Built React + Vite UI (auth + demo login, chat with tool traces, live cart, ₹2,000 approval step, order tracking, profile modal)
- [x] Connected and seeded MongoDB Atlas (`twiggy_genie`)
- [x] Passed unit tests (`13/13`), frontend build, and live API/MCP smoke test (including replay and cross-user 403 checks)
- [x] Cleaned up leftover/generated files (`backend/`, `client/dist/`)

## Remaining

- [ ] Run full Gemini eval suite (`node evals/run_evals.js`) and record results in `README.md`
- [ ] Deploy frontend and backend for production demo
- [ ] Rotate the Atlas password and Gemini API key shared during setup
