---
name: python-asyncio-timeouts-clients
description: Reusing async HTTP connection pools across requests and applying structured asyncio.timeout() deadlines.
---

# Python asyncio.timeout(), Shared httpx/aiohttp Sessions & Shutdown

## Client Pool & Deadline Hygiene
- Create one shared `httpx.AsyncClient` / `aiohttp.ClientSession` per app lifespan (closed cleanly on shutdown) rather than instantiating a new client per request, which leaks sockets and disables TLS session reuse.
- Wrap external calls in `async with asyncio.timeout(seconds):` and attach explicit connect/read/pool timeouts on the client.
