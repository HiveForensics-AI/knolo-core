# Recording Rules, Alerting Hygiene, and Vector Matching

Expensive fan-out queries executed repeatedly by Grafana dashboards and alert evaluators starve Prometheus query concurrency.

## Structuring recording rules cleanly

- Follow the `level:metric:operations` naming convention (for example `job:http_requests:rate5m`) and pre-aggregate high-fanout `sum by (...) (rate(...[5m]))` queries into recording rules evaluated once per rule interval.
- Avoid deeply nested subqueries (`metric[1h:1m]`) on raw high-cardinality counters in dashboards; evaluate against recording rules instead.

## Avoiding silent alert failures

- Always attach a `for:` duration (at least 2–3 evaluation intervals) on symptom alerts to suppress single-scrape transients.
- Beware `absent(up{job="payments"})`: it fires ONLY when zero series match; if a target exists with `up == 0`, `absent()` does NOT fire — pair `up == 0` with `absent()` (or `absent_over_time(...[5m])`) to catch both crashed targets and missing scrape jobs.
- Watch many-to-one joins (`* on(pod) group_left(node) kube_pod_info`): duplicate right-hand labels abort the entire alert evaluation (`found duplicate series for the match group`).
