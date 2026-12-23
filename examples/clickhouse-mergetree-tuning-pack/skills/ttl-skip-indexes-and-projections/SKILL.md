# Data-Skipping Indexes, Projections, and TTL Hygiene

Secondary data-skipping indexes and TTL rules help enormously when configured tightly — or silently waste CPU/I/O when mismatched to data distribution.

## Choosing skipping indexes vs Projections

- `minmax` skip indexes work ONLY when the indexed column correlates physically with the table's `ORDER BY` sort order (such as `event_time` when ordered by `(service, ingest_time)`).
- `bloom_filter` / `ngrambf_v1` skip indexes work for rare needle-in-a-haystack lookups (`trace_id`, `error_hash`) ONLY if the granule size (`GRANULARITY 1`–`4`) does not contain every possible value inside every granule!
- When queries filter on a completely orthogonal key that does NOT correlate with `ORDER BY`, add a **Projection** (`ALTER TABLE ... ADD PROJECTION ... (SELECT * ORDER BY user_id, ts)`) or a Materialized View rather than a useless skip index.
- Configure `TTL ts + INTERVAL 90 DAY DELETE` with `ttl_only_drop_parts = 1` aligned to `PARTITION BY` boundaries so ClickHouse drops entire expired partitions in O(1) metadata time instead of rewriting partially expired parts!
