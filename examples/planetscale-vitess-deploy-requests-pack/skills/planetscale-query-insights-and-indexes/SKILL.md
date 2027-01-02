---
name: planetscale-query-insights-and-indexes
description: Eliminate full table scans and hot primaries in PlanetScale by auditing Query Insights rows-read ratios and routing analytics onto read-only regions.
---
# Query Insights & Read Scaling

## Performance Hygiene
- Audit **PlanetScale Insights** weekly for queries with high `rows_read / rows_returned` ratios (>100x) or high `p99` latency—unindexed queries burn primary CPU and inflate row-read metrics rapidly.
- Route reporting, exports, and heavy read APIs to dedicated **Read-Only Regions** (or replica credentials) while keeping critical read-after-write flows on the primary.
- Use `pscale` CLI + PlanetScale Boost (or application Redis caching) selectively on measured hot read queries.
