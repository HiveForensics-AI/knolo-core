---
name: cardinality-relabel-and-sample-limits
description: Stop high-cardinality labels from OOM-killing cluster Prometheus servers.
---
# metricRelabelings Drop Rules & Per-Target sampleLimit

## Operational Guidance
- Set sensible sampleLimit and targetLimit on Prometheus CRs and ServiceMonitors, dropping unbounded labels (like user_id, request_id, or raw URL paths) via metricRelabelings.
- Audit top series generators weekly using Prometheus /tsdb-status API (headStats.seriesCountByMetricName) before memory grows out of bounds.
