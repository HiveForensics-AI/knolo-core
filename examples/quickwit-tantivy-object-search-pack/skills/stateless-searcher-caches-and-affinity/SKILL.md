---
name: stateless-searcher-caches-and-affinity
description: Size Quickwit searcher split-footer and fast-field caches with rendezvous routing for hot queries.
---
# Stateless Searcher Split Caching & Rendezvous Locality

## Operational Guidance
- Allocate generous RAM to searcher.split_footer_cache_capacity and fast_field_cache_capacity so repeated dashboard queries hit warm Tantivy footers in memory without re-fetching from S3.
- Rely on Quickwit rendezvous hashing across searcher pods and set realistic split_store_max_num_bytes on local NVMe scratch disks so hot 24-hour splits serve sub-second latency.
