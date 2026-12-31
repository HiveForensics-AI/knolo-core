---
name: registration-lockdown-and-s3-lifecycle-hygiene
description: Restrict Huly workspace registration via invite-only settings and monitor Redpanda/Elasticsearch disk usage.
---
# Workspace Registration Controls & Disk Capacity Guardrails

## Operational Guidance
- Set DISABLE_SIGNUP or invite-only workspace creation policies on private company deployments and enforce HTTPS everywhere with HSTS and strong SECRET tokens.
- Monitor Redpanda log retention, Elasticsearch/OpenSearch watermark thresholds, and MinIO bucket growth so full-text search indexing stays responsive as workspace volume grows.
