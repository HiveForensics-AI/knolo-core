---
name: s3-attachments-and-webhook-throttling
description: Configure NocoDB S3/MinIO attachment storage and bound API/webhook fanout on bulk CSV imports.
---
# S3 Attachment Storage & Bulk-Import Webhook Guardrails

## Operational Guidance
- Store NocoDB file attachments on S3-compatible object storage instead of local container disk so horizontally scaled pods serve uploads consistently.
- Pause or batch-debounce NocoDB record-level webhooks before running 10,000-row CSV imports so downstream automation services are not flooded by synchronous per-row webhook bursts.
