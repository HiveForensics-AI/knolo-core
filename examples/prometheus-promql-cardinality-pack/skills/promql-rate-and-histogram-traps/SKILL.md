# PromQL Traps: `rate()`, Counter Resets, and `histogram_quantile()`

Valid-looking PromQL queries silently produce wildly inaccurate dashboards and false-negative alerts when aggregation order or scrape-interval windows are misconfigured.

## `rate()`, `irate()`, and `increase()` rules

- Always size `rate(m[W])` windows `W` to at least **4x the scrape interval** (for example `2m` for a `30s` scrape interval) so a single missed scrape or jitter still leaves >= 2 data points in the range vector.
- NEVER put `sum()` or `avg()` INSIDE `rate()` (like `rate(sum(http_requests_total)[5m])` — invalid/wrong): ALWAYS compute `rate()` per counter series FIRST (`sum by (service) (rate(http_requests_total[5m]))`) so Prometheus handles individual pod counter resets accurately!
- Reserve `irate()` strictly for fast-moving volatile graphs; NEVER use `irate()` in alerting rules because it inspects only the last two samples and ignores sustained spikes earlier in the window.

## Correct `histogram_quantile()` math

- Always aggregate `sum by (le, service) (rate(http_request_duration_seconds_bucket[5m]))` BEFORE passing into `histogram_quantile(0.99, ...)` — you MUST preserve the `le` label inside `by (...)` and NEVER average pre-computed quantiles across pods!
- Consider Prometheus Native Histograms (exponential buckets) when classic fixed bucket boundaries become too coarse around tail latencies.
