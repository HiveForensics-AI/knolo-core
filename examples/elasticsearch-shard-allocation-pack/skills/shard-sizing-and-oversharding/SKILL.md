# Shard Sizing and Preventing Oversharding Collapse

Every Lucene shard consumes JVM heap memory, file descriptors, cluster-state metadata, and master-node coordination CPU even when completely empty. Thousands of tiny 50 MB shards bring a multi-terabyte cluster to its knees far faster than raw data volume.

## Proven shard-sizing targets

- Aim for **10 GiB–50 GiB per primary shard** (typically 10–30 GiB for latency-sensitive search, 30–50 GiB for append-heavy logs/metrics) and keep total active shards per data node well under **20 shards per GiB of JVM heap** (ideally <= 500–600 shards per 30 GiB heap node).
- STOP creating fixed daily indices (`logs-2026.12.23`) for low-volume streams! Use **Data Streams + ILM / ISM size-and-age rollover** (`max_primary_shard_size: 30gb`, `max_age: 30d`) so tiny services stay in one cleanly sized shard while high-volume streams roll over smoothly!
- Keep `number_of_replicas: 1` (at minimum) on production indices so a single node reboot never leaves the cluster `RED` with unallocated primary shards.
