---
name: msk-cruise-control-and-upgrades
description: Rebalance newly added AWS MSK brokers cleanly and survive rolling patches with Cruise Control, acks=all, and client reconnect backoff.
---
# Broker Scaling & Rolling Patch Resilience

## Operations
- Adding brokers to an MSK cluster does **not** automatically move existing partitions—enable MSK Intelligent Rebalancing (Express brokers) or run **Cruise Control** after scale-outs to spread CPU and disk evenly.
- Verify all clients configure `acks=all`, `retries`, and multi-broker bootstrap strings (`>= 3` brokers across AZs) before triggering MSK version upgrades.
- Enable `PER_TOPIC_PER_BROKER` Open Monitoring (JMX/Node Exporter) and alert on `UnderReplicatedPartitions > 0` and `ActiveControllerCount != 1`.
