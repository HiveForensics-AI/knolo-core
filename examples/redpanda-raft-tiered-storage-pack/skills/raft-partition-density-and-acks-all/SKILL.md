# Raft Partition Budgeting & Producer Durability

## Avoiding Memory & Election Overhead
- Each partition replica maintains a Raft state machine and write buffer; keep partition-replicas per core within Redpanda's documented guideline (typically <= 1,000–2,000 replicas/core depending on RAM) rather than creating 50,000 tiny 1-msg/sec topics.
- Configure producers with `acks=all`, `enable.idempotence=true`, and `compression.type=zstd` (or `lz4`), and deploy at least 3 brokers across 3 availability zones with `default_topic_replications=3`.
- Always run `rpk iotune` on production NVMe volumes before starting brokers so the Seastar I/O scheduler has accurate device bandwidth and IOPS profiles.\n