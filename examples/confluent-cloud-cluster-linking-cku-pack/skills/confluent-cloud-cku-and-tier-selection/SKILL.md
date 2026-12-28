---
name: confluent-cloud-cku-and-tier-selection
description: Avoid Confluent Cloud throttling and overpaying by matching cluster tiers to throughput/network needs and keeping Dedicated CKU utilization below 70%.
---
# Confluent Cloud Tier & CKU Capacity Planning

## Capacity Rules
- Choose the right `confluent-cloud` cluster tier: **Standard** for elastic dev/mid-volume workloads without PrivateLink, **Enterprise / Freight** for high-throughput low-cost serverless or private-networking workloads, and **Dedicated (CKU)** when strict isolation, custom retention, or predictable high-throughput SLAs are required.
- On Dedicated clusters, keep sustained CKU load (`cluster_load_percent`) below `60–70%` and respect per-CKU partition/connection/egress limits (e.g. ~50 MB/s write / 150 MB/s read / 4,500 partitions per CKU, single-AZ vs multi-AZ) so failovers never push surviving AZs into throttling.
- Remember shrinking Dedicated CKUs takes careful planning and downtime/rebalancing—scale up deliberately and set retention/partition counts cleanly.
