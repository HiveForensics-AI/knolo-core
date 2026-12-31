---
name: provider-retries-and-selfhosted-stack-hygiene
description: Use bounded Helicone-Retry-Enabled policies and monitor ClickHouse/Postgres ingestion health in self-hosted clusters.
---
# Bounded Provider Retries & Self-Hosted Stack Operations

## Operational Guidance
- Keep Helicone-Retry-Enabled bounded with explicit max-retries and exponential backoff factor so upstream 429/503 storms do not amplify latency beyond frontend gateway timeouts.
- In self-hosted Helicone deployments, monitor Jawn worker logs, ClickHouse disk usage, and Kafka/SQS ingestion queues, rotating provider keys without downtime.
