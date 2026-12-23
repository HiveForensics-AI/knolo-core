# MetricsQL Query Safety, Caching & Downsampling

## Keeping Dashboards Fast and Predictable
- Bound `vmselect` blast radius with `-search.maxQueryDuration=30s`, `-search.maxSamplesPerQuery`, and `-search.maxConcurrentRequests` so a single unindexed `{__name__=~".*"}` regex query cannot OOM `vmselect`.
- Prefer exact label matchers (`job="api"`) and anchored regexes over unanchored `=~"*foo*"` scans, and use `rollup_rate` / `rate` over windows at least `2x–4x` the scrape interval to absorb scrape jitter.
- Use `-retentionPeriod` per business tier and downsampling filters (`-downsampling.period`) on long-term archives to reduce disk footprint without sacrificing recent high-resolution alerts.\n