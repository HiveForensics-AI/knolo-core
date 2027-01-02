# VictoriaMetrics High-Cardinality & IndexDB Churn Control

## Protecting IndexDbChurnGuard Limits
Although VictoriaMetrics compresses time-series aggressively, high label churn (ephemeral container IDs, request UUIDs, raw query paths) rapidly inflates `indexdb` memory and slows inverted-index lookups.
- Configure `-search.maxUniqueTimeseries` and enable per-day index rotation (default in modern VictoriaMetrics) alongside `-maxLabelsPerTimeseries=30` (`IndexDbChurnGuard`) to stop runaway scrape targets from exhausting `vmstorage` RAM.
- Use `/api/v1/status/tsdb` regularly to inspect `seriesCountByMetricName` and `labelValueCountByLabelName`, and drop unbounded labels at the edge in `vmagent` using `metric_relabel_configs` (`action: labeldrop`).
- Set `-memory.allowedPercent=60` on shared nodes or `80` on dedicated `vmstorage` hosts so the OS page cache retains enough headroom for mmap index/data files.\n