---
name: questdb-symbol-capacity-and-partition-sizing
description: Prevent QuestDB memory bloat and file-descriptor exhaustion by sizing SYMBOL capacity accurately and matching partition intervals to ingest volume.
---
# SYMBOL Columns & Partition Sizing

## Schema & Storage Tuning
- Use `SYMBOL CAPACITY <next_power_of_two>` (with `CACHE` enabled for hot keys) for repeating string dimensions (`ticker`, `exchange`, `device_id`) and use `VARCHAR` (not `SYMBOL`) for high-cardinality free-form strings or UUIDs.
- Choose `PARTITION BY` (`HOUR`, `DAY`, `WEEK`, `MONTH`) so active partitions hold millions of rows rather than thousands of tiny directories that exhaust Linux `vm.max_map_count` and file descriptors.
- Tune `cairo.o3.min.lag` and `cairo.o3.max.lag` when ingesting mildly out-of-order feeds so QuestDB sorts records in memory before rewriting on-disk partitions.
