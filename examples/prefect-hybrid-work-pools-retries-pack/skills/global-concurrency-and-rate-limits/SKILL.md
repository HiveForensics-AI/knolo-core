---
name: global-concurrency-and-rate-limits
description: Protect downstream warehouses and APIs with Prefect global concurrency limits and tag-based slots.
---
# Global Concurrency Limits & Downstream API Throttling

## Operational Guidance
- Wrap database bulk loads and third-party API calls in Prefect concurrency() / rate_limit() contexts so parallel dynamic .map() runs cannot exceed Snowflake/Postgres connection caps or HTTP 429 quotas.
- Attach short slot_decay_per_second policies for token-bucket API rate limits while keeping hard slot caps with automatic lease renewal for long-running ETL locks.
