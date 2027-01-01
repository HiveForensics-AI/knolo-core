---
name: rpk-iotune-and-continuous-partition-balancing
description: Maximize NVMe throughput and keep Raft leaders balanced across AZs.
---
# rpk Hardware Autotuning & Continuous Data Balancing

## Operational Guidance
- Execute rpk redpanda tune all and rpk iotune on bare-metal/EC2 instances before cluster bootstrap so Redpanda Seastar threads align cleanly with IRQ affinity and NVMe queues.
- Enable partition_autobalancing_mode=continuous with rack_awareness enabled so broker replacements automatically rebalance leaders across availability zones.
