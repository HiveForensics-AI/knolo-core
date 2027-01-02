---
name: connector-rebalancing-and-task-isolation
description: Prevent stop-the-world Kafka Connect pauses and isolate noisy connectors across dedicated clusters.
---
# Cooperative Incremental Rebalancing & Worker Pool Isolation

## Rebalance & Blast-Radius Control
- Use `connect.protocol=sessioned` (incremental cooperative rebalancing) so adding or restarting one connector does not pause unrelated running tasks.
- Separate high-throughput CDC source connectors from flaky external HTTP sink connectors into distinct Connect worker pools to avoid JVM heap and thread exhaustion.
