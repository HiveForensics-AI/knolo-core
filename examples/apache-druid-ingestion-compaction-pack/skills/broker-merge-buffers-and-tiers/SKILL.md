---
name: broker-merge-buffers-and-tiers
description: Isolate interactive dashboard queries from heavy GroupBy scans using Druid query lanes and hot/cold Historical tiers.
---
# Broker Merge Buffers, Historical Tiering & Query Laning

## Latency & Tier Governance
- Route recent 7-30 day hot segments onto NVMe Historical tiers and age colder intervals onto cheaper HDD/S3-backed tiers via Coordinator load rules.
- Enable `hiLo` or `manual` query laning on Brokers and cap `maxScatterGatherBytes` / `timeout` per query context so one unbounded `GROUP BY` cannot starve interactive user dashboards.
