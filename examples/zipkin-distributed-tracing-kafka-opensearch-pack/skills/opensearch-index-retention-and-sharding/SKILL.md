---
name: opensearch-index-retention-and-sharding
description: Control Zipkin trace storage costs with bounded daily indices and automatic ISM deletion.
---
# OpenSearch Daily Index Sizing & ISM Retention

## Operational Guidance
- Configure ES_HOSTS, ES_DATE_SEPARATOR, and index shard/replica counts sized to daily GB intake, pairing with OpenSearch ISM policies to delete trace indices after 7-14 days.
- Disable indexing of high-cardinality custom tag values where unnecessary to avoid OpenSearch mapping explosions.
