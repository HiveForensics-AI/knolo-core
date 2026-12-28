---
name: cache-key-query-sort-and-purge
description: Normalize cache keys by ignoring marketing parameters and use Cache-Tag purges instead of wildcard flushes.
---
# Query String Sorting, Vary Hygiene & Tag-Based Cache Purging

## Cache Key Discipline
- Enable `Query String Sort` and strip non-content tracking parameters (`utm_*`, `fbclid`) from Pull Zone cache keys to keep cache hit ratios above 95%.
- Tag dynamic responses with `CDN-Tag` headers and purge targeted tags via API instead of executing full-zone purges that spike origin CPU.
