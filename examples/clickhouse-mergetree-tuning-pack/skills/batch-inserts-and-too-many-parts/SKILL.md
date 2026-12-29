# Avoiding `Too many parts` and Partition Over-Fragmentation

Every `INSERT` into a MergeTree table creates at least one immutable on-disk part per referenced partition. Inserting one row per HTTP request immediately overwhelms background merges and throws `Too many parts (300)`.

## Mandatory ingestion and partitioning hygiene

- Batch inserts client-side into chunks of **10,000–100,000 rows** (at <= ~1 insert/second per table) OR enable server-side `async_insert = 1` + `wait_for_async_insert = 1` with tuned `async_insert_max_data_size` and `async_insert_busy_timeout_ms`.
- Keep `PARTITION BY` coarse — monthly (`toYYYYMM(ts)`) or at most daily for multi-terabyte streams, aiming for tens to a few hundred total partitions! NEVER partition by high-cardinality keys (`user_id`, `tenant_id`, hourly partitions across years): a single insert touching 500 partitions spawns 500 parts atomically!
- Never use `ALTER TABLE ... UPDATE` / `DELETE` mutations for high-rate OLTP row changes: mutations rewrite entire parts asynchronously on disk.
