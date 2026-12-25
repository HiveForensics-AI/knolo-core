---
name: edge-cache-keys-and-variants
description: Normalize Cloudflare Workers Cache API keys, Vary headers, and stale-while-revalidate flows safely.
---
# Edge Cache Key Normalization & Stale-While-Revalidate

## Cache Key Hygiene
- Strip non-semantic query parameters (utm_*, fbclid, gclid) before constructing `new Request(canonicalUrl)` cache keys so cache hit ratio does not fragment under marketing links.
- Never pass raw `Authorization` or `Cookie` headers into shared edge cache entries; partition tenant-specific payloads using an HMAC-derived cache namespace or bypass the Cache API entirely.
- Explicitly clone responses (`response.clone()`) before passing to `ctx.waitUntil(cache.put(cacheKey, clone))` so the streaming body returned to the client is not locked.

## Stale-While-Revalidate & Thundering Herds
- Emit `Cache-Control: public, max-age=60, stale-while-revalidate=300` and coalesce concurrent origin revalidations using a short-lived Durable Object lease or origin request coalescing.
- Bound origin fetch timeouts with `AbortSignal.timeout(...)` so a stalled upstream does not exhaust Worker wall-clock or concurrent connection quotas.
