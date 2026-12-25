---
name: nodejs-abortsignal-fetch-shutdown
description: Attaching AbortSignal.timeout() to every fetch, draining response bodies, and closing HTTP servers cleanly on SIGTERM.
---

# Node.js AbortSignal Timeouts, Undici Pool Hygiene & Graceful Draining

## Outbound HTTP & Shutdown Safety
- Attach `signal: AbortSignal.timeout(ms)` (or `AbortSignal.any([reqSignal, AbortSignal.timeout(ms)])`) to every `fetch()` call, and always consume or `await res.body?.cancel()` so undici keepalive sockets return to the pool instead of leaking.
- On `SIGTERM`, flip readiness probes unhealthy first, wait for LB drain, call `server.close()`, and bound remaining keepalive sockets via `server.closeIdleConnections()`.
