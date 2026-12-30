---
name: webhook-idempotency-and-execution-retention
description: Configure AP_EXECUTION_DATA_RETENTION_DAYS and design idempotent webhook flows against duplicate retries.
---
# Execution-Log Retention Bounds & Idempotent Webhook Flows

## Operational Guidance
- Set AP_EXECUTION_DATA_RETENTION_DAYS (for example 14-30 days) and offload large execution payloads to S3 (AP_FILE_STORAGE_LOCATION=S3) so verbose JSON step logs do not bloat PostgreSQL.
- Enforce deduplication keys inside webhook-triggered flows and monitor failed flow-run alerts via Slack/email notifications so broken OAuth tokens are refreshed promptly.
