---
name: warehouse-credentials-and-query-result-caching
description: Scope Lightdash warehouse service accounts read-only and enable Redis/S3 result caching to curb warehouse spend.
---
# Read-Only Warehouse Credentials & Query Caching Controls

## Operational Guidance
- Connect Lightdash to BigQuery/Snowflake/Postgres/ClickHouse using a dedicated read-only service account restricted strictly to curated mart schemas with warehouse query timeouts and cost quotas.
- Enable Lightdash results caching (S3/GCS + Redis) and tune scheduler concurrency so Monday-morning Slack/email dashboard bursts reuse cached query results.
