---
name: netlify-edge-functions-and-background-tasks
description: Avoid Netlify Edge Function CPU timeouts by keeping edge logic sub-50ms and offloading heavy webhooks or AI jobs to 15-minute Background Functions.
---
# Edge vs Serverless vs Background Functions

## Compute Boundaries
- Reserve **Netlify Edge Functions** (Deno runtime at the edge) strictly for lightweight auth checks, geolocation rewrites, A/B cookie bucketing, and header injection within strict CPU budgets—never run heavy PDF generation, large DB queries, or slow LLM calls at the edge.
- Use **Background Functions** (`*-background.ts`, returning HTTP `202` immediately with up to 15 minutes runtime) for slow webhooks, email batches, and document processing, storing outputs in **Netlify Blobs** or S3.
- Validate webhook HMAC signatures on raw request text and keep sensitive secrets scoped cleanly to `Functions` (never exposed to browser build bundles via `VITE_*` / `NEXT_PUBLIC_*`).
