---
name: shared-subscriptions-and-cluster-discovery
description: Distribute high-volume IoT telemetry across consumer pools using MQTT 5 shared subscriptions and DNS/K8s discovery.
---
# MQTT 5 Shared Subscriptions & Split-Brain-Safe Cluster Discovery

## Operational Guidance
- Use MQTT 5 Shared Subscriptions ($share/<group>/<topic>) for backend ingestion workers so HiveMQ load-balances messages across horizontal consumer pods without duplicating payloads.
- Configure deterministic Kubernetes/DNS cluster discovery with explicit replication-factor (typically 2) and monitor com_hivemq_cluster_nodes_count to detect network partitions before split-brain state diverges.
