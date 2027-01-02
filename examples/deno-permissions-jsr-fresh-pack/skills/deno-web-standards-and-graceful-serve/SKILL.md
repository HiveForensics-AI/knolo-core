---
name: deno-web-standards-and-graceful-serve
description: Operate Deno HTTP servers cleanly with Deno.serve AbortController shutdown, pre-cached Docker layers, and built-in deno check/lint/test.
---
# Production Deno Runtime Operations

## Build & Shutdown
- Wire `Deno.addSignalListener('SIGTERM', () => controller.abort())` into `Deno.serve({ signal: controller.signal }, handler)` so in-flight HTTP responses drain cleanly before container exit.
- Pre-populate `DENO_DIR` during `docker build` via `deno cache main.ts` (or `deno install --entrypoint main.ts`) so production pods start offline with zero runtime network fetches.
- Gate CI on `deno fmt --check && deno lint && deno check && deno test --doc`.
