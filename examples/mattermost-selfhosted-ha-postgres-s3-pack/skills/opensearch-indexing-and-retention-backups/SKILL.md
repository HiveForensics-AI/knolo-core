---
name: opensearch-indexing-and-retention-backups
description: Offload full-text search to OpenSearch on large Mattermost deployments and schedule verified backups.
---
# OpenSearch Full-Text Offload & Verified Database/S3 Backups

## Operational Guidance
- Move full-text message search off PostgreSQL/Bleve onto dedicated OpenSearch/Elasticsearch once message volume crosses millions of posts so heavy wildcard searches never spike primary OLTP CPU.
- Enable Prometheus /metrics scraping on internal port 8067, configure explicit data retention policies where regulated, and periodically test restoring both the PostgreSQL dump and S3 bucket snapshot into staging.
