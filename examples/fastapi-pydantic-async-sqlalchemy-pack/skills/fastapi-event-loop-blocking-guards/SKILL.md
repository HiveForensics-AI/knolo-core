---
name: fastapi-event-loop-blocking-guards
description: Keep FastAPI P99 latency flat under concurrency by never running sync I/O inside async def routes and reusing pooled AsyncClient instances.
---
# Event-Loop Hygiene & Concurrency Safety

## Async vs Sync Rules
- Never call blocking libraries (`requests`, `psycopg2`, `time.sleep`, heavy `hashlib`/PDF parsing) inside an `async def` route—either declare the route as plain `def` (so FastAPI runs it in the threadpool) or offload via `anyio.to_thread.run_sync`.
- Reuse a single `httpx.AsyncClient` initialized in `lifespan` with explicit connect/read timeouts and connection limits instead of creating a new client per request.
- Avoid `BackgroundTasks` for critical durable workflows (payments, webhooks); publish to a durable queue so worker restarts never drop tasks.
