# `readPreference`, Retryable Writes, and Transaction Guardrails

Routing general application queries to `secondaryPreferred` looks like easy read scaling until replication lag breaks invariants and failover spikes collapse the primary.

## `readPreference` operational rules

- Keep transactional application reads on `primary` so queries see fresh state and failovers do not overload a primary that wasn't sized for total read load.
- Reserve `secondary` / `secondaryPreferred` for analytical/reporting queries that tolerate staleness, and cap lag via `maxStalenessSeconds` (minimum `90` seconds).
- Keep `retryWrites=true` enabled on MongoDB drivers so transient network drops or primary elections retry single-document writes and transaction commits automatically using internal `txnNumber` deduplication without creating duplicate inserts!
- Keep multi-document ACID transactions short (`<= 60s`, small working set, few documents): long transactions pin WiredTiger cache history, stall oplog visibility, and degrade cluster throughput severely.
