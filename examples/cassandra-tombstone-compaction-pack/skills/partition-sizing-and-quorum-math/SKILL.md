# Partition Sizing, Bucket Keys, and Strong Consistency Math

Cassandra scales linearly ONLY when queries hit a single bounded partition key and consistency levels satisfy strict quorum overlap.

## Data-modeling and consistency invariants

- Keep individual partitions comfortably **< 100 MiB** (ideally 1–50 MiB, `< 100,000` cells): unbounded time-series partitions (`PRIMARY KEY ((device_id), ts)`) grow indefinitely until compaction OOMs nodes! Add a deterministic time bucket to the partition key (`PRIMARY KEY ((device_id, yyyy_mm), ts)`).
- Reject `ALLOW FILTERING` and multi-partition unlogged `BATCH` statements in production code reviews: `BATCH` in Cassandra is for atomicity across tables (not bulk performance — sending 500 distinct partition keys in one `BATCH` hammers the coordinator node!). Send individual async prepared statements instead.
- For strongly consistent reads within a datacenter (`RF = 3`), pair **`WRITE = LOCAL_QUORUM`** (`2`) with **`READ = LOCAL_QUORUM`** (`2`) so `R + W > RF` (`2 + 2 > 3`) guarantees overlap on every query without cross-region WAN round trips!
