---
name: index-swaps-and-searchable-attribute-trimming
description: Keep sub-50ms search latency and compact LMDB index sizes.
---
# Atomic Index Swaps & Minimal Searchable/Filterable Schemas

## Operational Guidance
- Restrict Meilisearch searchableAttributes, filterableAttributes, and sortableAttributes strictly to fields used by queries instead of wildcard all-fields, reducing indexing latency and disk size.
- Rebuild major schema changes into a shadow index and promote atomically via POST /swap-indexes with zero user-facing downtime.
