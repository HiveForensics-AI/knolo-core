---
name: index-set-sharding-and-retention-lifecycle
description: Size Graylog OpenSearch index sets to 20-50 GB shards with explicit rotation and retention policies.
---
# OpenSearch Shard Sizing & Stream-Scoped Retention Sets

## Operational Guidance
- Segregate high-volume debug/firewall logs from long-retention security audit logs into separate Graylog Index Sets with distinct rotation sizes (targeting 20-50 GB per shard) and delete/close retention counts.
- Run explicit Graylog index field type mappings and keep dynamic field counts bounded (<1,000 fields per index) to prevent OpenSearch mapping explosions from unstructured JSON logs.
