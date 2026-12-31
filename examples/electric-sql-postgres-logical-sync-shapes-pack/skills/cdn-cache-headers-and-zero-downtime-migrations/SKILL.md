---
name: cdn-cache-headers-and-zero-downtime-migrations
description: Leverage immutable Shape chunk caching on CDNs and handle PostgreSQL DDL changes cleanly.
---
# CDN Shape Chunk Caching & Safe PostgreSQL DDL Migrations

## Operational Guidance
- Configure your CDN (Cloudflare/Fastly/CloudFront) to respect Electric's Cache-Control and ETag headers on historical Shape log offsets, collapsing thousands of concurrent client reconnects onto edge cache.
- Follow additive-first PostgreSQL migrations and handle 409 must-refetch Shape invalidation responses cleanly in client sync loops whenever synced columns change.
