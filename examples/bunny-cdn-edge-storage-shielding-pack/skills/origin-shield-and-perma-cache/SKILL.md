---
name: origin-shield-and-perma-cache
description: Protect origin servers from global cache-miss storms using Bunny Origin Shield and Perma-Cache storage zones.
---
# Bunny CDN Origin Shielding, Perma-Cache & Request Coalescing

## Origin Protection & Hit Ratio
- Enable Origin Shield on `bunny` Pull Zones so cache misses across 100+ global PoPs collapse through a single shield region instead of hammering origin servers.
- Pair Perma-Cache with geo-replicated Edge Storage Zones for immutable versioned media assets so edge evictions never traverse back to cloud egress-billed buckets.
