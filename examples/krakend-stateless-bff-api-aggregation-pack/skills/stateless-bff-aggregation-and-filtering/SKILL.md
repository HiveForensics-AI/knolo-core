---
name: stateless-bff-aggregation-and-filtering
description: Aggregate multiple microservice responses into slim BFF payloads using KrakenD allow/deny field filters.
---
# Stateless BFF Aggregation & Response Payload Slimming

## Operational Guidance
- Use KrakenD endpoint allow lists (strictly preferring allow over deny) and field renaming/grouping to strip internal microservice fields before responses reach mobile or browser clients.
- Set tight per-endpoint timeout budgets and return_error_details only on internal dev builds so a single slow optional backend degrades gracefully instead of blocking the composite BFF response.
