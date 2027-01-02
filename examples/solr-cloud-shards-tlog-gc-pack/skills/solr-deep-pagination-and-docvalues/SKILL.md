---
name: solr-deep-pagination-and-docvalues
description: Eliminate Solr JVM heap OOMs from deep start= offsets and uninverted FieldCaches by enforcing cursorMark and docValues=true.
---
# Deep Pagination & DocValues Heap Safety

## Query Memory Rules
- Enable `docValues="true"` on every field used for sorting, faceting, grouping, or function queries so Solr reads column-oriented OS page-cache files instead of uninverting terms onto JVM heap.
- Ban deep `start=50000&rows=100` pagination in distributed collections (which multiplies heap work across every shard); require `cursorMark` with a deterministic tie-breaker sort (`score desc, id asc`).
- Set `timeAllowed` and `maxBooleanClauses` circuit breakers to abort runaway wildcard or regex queries before they stall worker threads.
