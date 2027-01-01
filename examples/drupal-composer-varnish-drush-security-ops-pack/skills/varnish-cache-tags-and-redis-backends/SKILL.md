---
name: varnish-cache-tags-and-redis-backends
description: Achieve high anonymous cache hit ratios with instant surgical invalidation on content edits.
---
# Varnish Purge Cache Tags & Redis Cache Bins

## Operational Guidance
- Use the Drupal Purge module with Varnish X-Cache-Tags headers (stripped before leaving edge) so editing one node invalidates only affected pages rather than flushing the entire cache.
- Offload Drupal cache bins (render, dynamic_page_cache, entity) to Redis to reduce MySQL/PostgreSQL read load.
