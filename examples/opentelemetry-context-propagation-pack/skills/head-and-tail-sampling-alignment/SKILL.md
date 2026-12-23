# Head Sampling vs Collector Tail Sampling Alignment

Mismatched sampling rules across microservices produce broken half-traces with missing root spans or skewed RED (Rate, Error, Duration) metrics.

## Keeping traces intact across hops

- Use `ParentBased` wrapping `TraceIdRatioBased(p)` consistently at service entry points so once a root decision is recorded in `traceparent` bit `0`, every downstream service honors that exact decision.
- When deploying OpenTelemetry Collector `tailsampling` (retaining 100% of error and slow traces while sampling healthy traces down), you MUST place a `loadbalancing` exporter keyed by `traceID` ahead of the tail-sampling Collector tier so ALL spans for the same `trace_id` land on the SAME Collector instance before `decision_wait` expires!

## Separating metrics from sampled traces

- Compute accurate latency histograms and error-rate counters BEFORE tail sampling (either directly in SDK metrics or via Collector `spanmetrics` connector ahead of `tailsampling`), because sampled traces distort raw request rates unless weighted by exact adjusted counts (`th` threshold in W3C probabilistic sampling).
