---
name: logstash-persistent-queues-and-dlq
description: Eliminate silent event loss on restarts and mapping-type errors in Logstash by enabling Persistent Queues and Dead Letter Queues.
---
# Logstash Persistent Queues & Dead Letter Queues

## Durability Standards
- Enable `queue.type: persisted` with explicit `queue.max_bytes` (sized below dedicated NVMe disk capacity) in `logstash` so in-flight events survive JVM restarts and downstream Elasticsearch/OpenSearch backpressure without dropping data.
- Enable `dead_letter_queue.enable: true` with `dead_letter_queue.max_bytes` so HTTP 400/404 mapping conflicts (e.g. string sent to integer field) route to disk instead of blocking the entire pipeline or disappearing silently.
- Build a dedicated DLQ-reader pipeline (`input { dead_letter_queue { ... } }`) to normalize/fix rejected fields and replay them cleanly.
