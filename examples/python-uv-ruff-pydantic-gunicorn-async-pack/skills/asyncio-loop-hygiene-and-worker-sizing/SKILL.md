---
name: asyncio-loop-hygiene-and-worker-sizing
description: Keep FastAPI/ASGI services responsive under mixed I/O and CPU loads.
---
# Asyncio Event-Loop Stall Prevention & Worker Concurrency Limits

## Operational Guidance
- Never run blocking synchronous DB drivers, requests, or heavy CPU loops directly inside asyncio coroutines; use async drivers or offload via asyncio.to_thread / bounded process pools.
- Configure --limit-concurrency, graceful-timeout, and max-requests-jitter on Uvicorn/Gunicorn workers to prevent memory fragmentation leaks.
