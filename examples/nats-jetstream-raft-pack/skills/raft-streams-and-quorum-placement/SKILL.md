# JetStream Raft Streams, Replicas, and Placement Hygiene

NATS JetStream runs Raft consensus groups at TWO layers: one cluster-wide **meta-group** tracking stream/consumer definitions, and independent per-stream and per-consumer Raft groups replicating message payloads and ack state.

## Quorum and placement invariants

- Use **3** or **5** JetStream-enabled servers per cluster and set stream `Replicas: 3` (or `5` for critical ledgers; never `2` or `4`!) so losing a single server or AZ preserves write quorum automatically without data loss.
- Use `placement.tags` (matching server `server_tags: ["az:us-east-1a"]`) and `max_msgs` / `max_bytes` / `max_age` explicit stream ceilings on EVERY stream so an unconsumed stream never fills `/var/lib/nats` disk and crashes the server!
- Choose `Storage: File` for durable workloads on fast local SSD/NVMe with explicit `sync_interval` (or `sync_always: true` when strict per-message fsync durability is mandatory over throughput); reserve `Storage: Memory` strictly for ephemeral high-speed caches.
