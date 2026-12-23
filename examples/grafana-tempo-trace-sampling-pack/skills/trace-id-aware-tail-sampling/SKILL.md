# TraceIdAwareTailSampling Without Split-Trace Drops

## Routing Every Span of a Trace to One Collector
Tail sampling decides whether to keep a trace only after inspecting its error status or total latency.
- Deploy a two-tier OpenTelemetry Collector pipeline: stateless edge gateways using `loadbalancing` exporter keyed by `routing_key: traceID` feeding stateful tail-sampling collectors (`TraceIdAwareTailSampling`). Without trace-ID routing, sibling spans land on different pods and get randomly dropped.
- Always combine 100% error/high-latency sampling policies with a low-percentage probabilistic baseline (1–5%) so latency percentiles remain statistically grounded.
- Set `decision_wait` (e.g. `10s`–`30s`) longer than p99 request duration while sizing `num_traces` to fit collector RAM.\n