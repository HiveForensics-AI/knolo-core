---
name: relay-quotas-and-snuba-retention
description: Prevent a noisy release error loop from filling ClickHouse disks and dropping all telemetry.
---
# Relay Dynamic Sampling, Per-Project Quotas & Snuba Retention

## Operational Guidance
- Configure per-project Sentry Relay rate limits and inbound data filters (legacy browsers, healthcheck bots) plus dynamic trace sampling before spikes overwhelm Kafka/Snuba.
- Set SENTRY_EVENT_RETENTION_DAYS conservatively (30-90 days) and monitor ClickHouse/Snuba disk usage and Kafka consumer lag continuously.
