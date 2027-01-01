---
name: two-tier-gateway-tail-sampling
description: Keep 100% of error and slow traces while sampling routine 200 OK traffic down to 1-5%.
---
# Two-Tier LoadBalancing Exporter for Accurate Tail Sampling

## Operational Guidance
- Deploy a stateless front tier using loadbalancing exporter (routing_key: traceID) into a stateful tail_sampling gateway tier so all spans of one trace land on the exact same collector pod.
- Size tail_sampling decision_wait and num_traces carefully to host memory and monitor otelcol_processor_tail_sampling_count_traces_sampled.
