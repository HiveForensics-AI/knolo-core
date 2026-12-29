# MergeTree `ORDER BY` and Sparse Primary Index Design

ClickHouse does NOT build a B-tree index per row: its primary key (`ORDER BY`) builds a **sparse** index storing ONE entry per granule (default `index_granularity = 8192` rows). Column ordering inside `ORDER BY` governs 10x–100x query scan differences.

## Optimal `ORDER BY` column ordering rules

- Place the columns filtered most frequently in `WHERE` clauses FIRST, ordered from **lowest cardinality to highest cardinality** (for example `ORDER BY (tenant_id, service, toStartOfHour(ts), ts)` rather than putting high-cardinality raw `timestamp` or `request_id` first!).
- Remember that filtering on column #2 without constraining column #1 still forces ClickHouse to scan wide ranges unless column #1 has very low cardinality.
- Use `LowCardinality(String)` for repeated categorical strings (`service`, `region`, `status_code`, fewer than ~10k distinct values per part) to slash both memory and disk footprint via dictionary encoding.
- Avoid putting `Nullable(...)` columns inside `ORDER BY` unless explicitly required (`allow_nullable_key = 1` hurts index performance and adds separate `.null.bin` streams); prefer non-null sentinel defaults where domain semantics allow.
