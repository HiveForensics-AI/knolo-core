# Fast LogQL Pipelines & Line-Filter Ordering

## Minimizing Bytes Scanned Per Query
- Place plain-text line filters (`|= "ERROR" != "healthcheck"`) *before* JSON/logfmt parsers (`| json | status >= 500`); Loki skips parsing non-matching lines entirely, cutting CPU 5x–20x.
- Bound query time ranges with `max_query_length` and split long lookbacks across query-frontend shards (`split_queries_by_interval: 15m`).
- Convert high-frequency dashboard alert expressions (`rate({app="checkout"} |= "500" [5m])`) into **Loki Ruler Recording Rules** written to Prometheus/Mimir so dashboards never re-scan terabytes of logs.\n