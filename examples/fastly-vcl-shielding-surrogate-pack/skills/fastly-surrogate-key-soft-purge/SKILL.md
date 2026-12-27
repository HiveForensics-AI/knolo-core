---
name: fastly-surrogate-key-soft-purge
description: Invalidate millions of edge-cached objects in 150ms on Fastly without thundering-herd origin collapses using Surrogate-Key soft purges and SWR.
---
# Fastly Surrogate-Key Instant Soft Purge

## Cache Invalidation Standards
- Tag dynamic responses with space-separated `Surrogate-Key` headers (e.g. `product-42 category-shoes homepage`) in `fastly` and prefer **Soft Purge** (`Fastly-Soft-Purge: 1`) paired with `Surrogate-Control: max-age=3600, stale-while-revalidate=60, stale-if-error=86400` so edge PoPs serve stale content instantaneously while revalidating asynchronously.
- Strip `Surrogate-Key` and internal debug headers in `vcl_deliver` (Fastly strips `Surrogate-Control` automatically, keep internal origin tags private).
- Cap unique keys per response and avoid purging wildcard/all keys during peak traffic.
