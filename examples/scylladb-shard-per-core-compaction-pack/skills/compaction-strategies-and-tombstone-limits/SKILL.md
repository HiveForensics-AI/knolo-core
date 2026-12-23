# Compaction Strategy Selection & Tombstone Prevention

## Matching Compaction to Workload Pattern
- **Incremental Compaction Strategy (ICS):** Preferred default for general read/write workloads; cuts temporary disk headroom from 50% (STCS) down to ~10–20%.
- **Time-Window Compaction Strategy (TWCS):** Required for immutable TTL time-series tables; never mix variable TTLs or out-of-order deletes into a TWCS table or expired SSTables will fail to drop cleanly.
- Avoid writing explicit `null` values on unset columns in `INSERT` statements (each `null` generates a cell tombstone); omit unset fields or use `UNSET` bindings in prepared statements.\n