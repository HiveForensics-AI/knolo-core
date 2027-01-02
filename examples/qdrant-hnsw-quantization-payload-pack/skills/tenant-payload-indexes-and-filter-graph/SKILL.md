# Qdrant Multi-Tenant Payload Indexes & Filterable HNSW

## Building PayloadMFilterGraph Correctly
When every query filters by `tenant_id`, a single global HNSW graph loses connectivity inside small tenant subsets and falls back to slow brute-force scans.
- Set `hnsw_config: { payload_m: 16, m: 0 }` (`PayloadMFilterGraph`) together with a keyword payload index specifying `is_tenant: true` on `tenant_id`. Qdrant builds dedicated connected sub-graphs per tenant and optimizes disk locality.
- Always create explicit payload indexes (`keyword`, `integer`, `float`, `datetime`) on every field used in `must` / `should` filter clauses before ingesting millions of points.\n