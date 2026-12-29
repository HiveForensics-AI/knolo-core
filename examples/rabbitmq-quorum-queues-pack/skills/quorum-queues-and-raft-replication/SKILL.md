# RabbitMQ Quorum Queues and Raft Consensus Replication

Classic Mirrored Queues (`ha-mode`) were deprecated and removed in RabbitMQ 4.0 due to split-brain data loss and synchronization stalls. Production replicated queues MUST use **Quorum Queues** (`x-queue-type: quorum`) backed by Erlang's `ra` Raft implementation.

## Quorum Queue deployment rules

- Run a **3-node** or **5-node** RabbitMQ cluster across availability zones; Quorum Queues replicate across `min(3, cluster_size)` members by default (configurable via `x-quorum-initial-group-size`), maintaining availability as long as a strict majority (`floor(N/2) + 1`) is online.
- Remember Quorum Queues are ALWAYS durable (`durable: true`), non-exclusive, and keep message bodies on disk (with in-memory Raft index) so large backlogs do not exhaust broker RAM the way classic queues did.
- Note functional differences before migrating: Quorum Queues do NOT support non-durable queues, global QoS (`global=true`), or arbitrary per-message priorities (`x-max-priority`) — use separate queues per priority tier if needed.
