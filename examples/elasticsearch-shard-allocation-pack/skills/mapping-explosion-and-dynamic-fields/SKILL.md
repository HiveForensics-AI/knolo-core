# Preventing Mapping Explosions and Cluster-State Bloat

When applications log arbitrary JSON payloads with dynamic keys (UUIDs, user IDs, raw HTTP headers, Kubernetes annotations as JSON object keys), dynamic mapping creates thousands of new field definitions, bloating cluster state across EVERY node until master elections time out!

## Schema defenses

- Set `"dynamic": "strict"` (reject unknown keys) or `"dynamic": false` (store in `_source` without indexing) on sensitive/structured indices, and NEVER raise `index.mapping.total_fields.limit` (default `1000`) to tens of thousands just to silence errors!
- Map unstructured key-value bags (HTTP headers, user metadata, dynamic labels) to the **`flattened`** (or `flat_object`) field type so arbitrary sub-keys stay searchable as keyword tokens while counting as ONE single field in cluster state!
- Disable `doc_values` only on fields never used for sorting/aggregations, and store exact-match identifiers (`trace_id`, `tenant_id`, `status_code`) as `keyword` (not `text` + `.keyword` multi-field unless full-text analysis is genuinely needed!).
