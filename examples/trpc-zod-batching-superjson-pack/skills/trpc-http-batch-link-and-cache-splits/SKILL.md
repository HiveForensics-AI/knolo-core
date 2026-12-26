---
name: trpc-http-batch-link-and-cache-splits
description: Prevent slow tRPC queries from head-of-line blocking fast requests using splitLink, httpBatchStreamLink, and maxURLLength caps.
---
# Batching & Performance Hygiene

## Transport Tuning
- Set `maxURLLength: 2083` on `httpBatchLink` so batched GET queries do not exceed proxy/CDN URL length limits and fail with HTTP 414.
- Use `splitLink` or `httpBatchStreamLink` to isolate slow analytical/LLM procedures from fast auth/UI queries, preventing one 5-second query from head-of-line blocking an entire batch response.
- Attach `Cache-Control` headers in `responseMeta` selectively only on public, non-authenticated `query` procedures—never cache personalized `protectedProcedure` responses on shared CDNs.
