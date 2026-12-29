# Label Cardinality Control and Relabeling Hygiene

Every unique combination of metric name plus label key/value pairs creates a distinct active time series in Prometheus TSDB head memory. One unbounded label causes rapid OOM kills across scrapers and Alertmanager.

## Labels that MUST NEVER appear on metrics

- Never put user IDs, email addresses, request IDs, trace IDs, raw IP addresses, container ephemeral PIDs, full URL paths (`/users/98231/orders`), or raw exception messages into Prometheus labels.
- Normalize HTTP paths to low-cardinality route templates (`/users/:id/orders`) before instrumentation, and bucket error reasons into a small fixed enum (`timeout`, `auth_failed`, `upstream_5xx`, `validation`).

## Server-side scrape safety nets

- Configure `sample_limit` and `label_limit` / `label_name_length_limit` / `label_value_length_limit` on every `scrape_config` job so a buggy deployment fails its scrape instead of crashing the entire Prometheus server.
- Use `metric_relabel_configs` (`action: labeldrop` or `action: drop`) as an emergency brake to drop runaway series before ingestion, and inspect `/api/v1/status/tsdb` top-10 cardinality tables weekly.
