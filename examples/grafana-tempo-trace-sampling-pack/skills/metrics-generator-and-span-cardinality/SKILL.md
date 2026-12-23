# Tempo Metrics Generator & Span-Metric Cardinality Control

## Safe RED Metrics & Service Graphs
- Enable Tempo's `metrics_generator` (`service-graphs`, `span-metrics`, `local-blocks`) with strict `dimensions` allowlists; never promote unbounded URL paths or UUID attributes into Prometheus span-metric labels.
- Normalize HTTP routes via `http.route` (`/orders/:id`) at instrumentation time rather than passing raw `url.path` (`/orders/984123`).\n