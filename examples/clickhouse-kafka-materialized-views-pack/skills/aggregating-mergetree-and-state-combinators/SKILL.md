---
name: aggregating-mergetree-and-state-combinators
description: Build exact rollups with SimpleAggregateFunction and AggregateFunction combinators while avoiding part-merge OOMs.
---
# AggregatingMergeTree -State/-Merge Combinators & Cardinality Control

## Incremental Rollups
- Prefer `SimpleAggregateFunction(sum/max/min, ...)` over heavy `AggregateFunction` states whenever mathematically associative, and pair `uniqState` / `quantileTDigestState` in MVs with matching `uniqMerge` / `quantileTDigestMerge` in queries.
- Bound rollup `ORDER BY` key cardinality (e.g. truncate timestamps to `toStartOfMinute` or `toStartOfHour`) so aggregated rollup tables stay orders of magnitude smaller than raw event logs.
