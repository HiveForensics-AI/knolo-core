---
name: typesense-memory-sizing-and-schema-fields
description: Prevent Typesense OOM crashes by marking display-only fields index:false, limiting facet fields, and budgeting RAM at 2-3x indexed dataset size.
---
# Typesense Memory Budgeting & Schema Hygiene

## Capacity Rules
- Remember `typesense` keeps its entire search index **in RAM**: budget server RAM at **2x–3x** the raw JSON size of indexed fields (plus headroom for zero-downtime reindex swaps and OS page cache).
- Explicitly set `"index": false` on display-only fields (`image_url`, `description_html`, `internal_metadata`) and enable `"facet": true` or `"infix": true` strictly on fields actually queried as facets or infix matches.
- Always batch updates via JSONL `POST /collections/{name}/documents/import?action=upsert` rather than single-document REST calls.
