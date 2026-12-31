---
name: token-cost-dashboards-and-tail-sampling
description: Combine OpenLLMetry token metrics with OTel Collector tail sampling to keep error/slow traces at 100%.
---
# Token Cost Metrics & Tail-Sampling Collector Policies

## Operational Guidance
- Derive Prometheus/Mimir span metrics (call rate, p99 latency, token consumption by gen_ai.request.model) at the OTel Collector before applying tail sampling so billing/SLO charts remain exact.
- Configure tail sampling to keep 100% of error spans and high-latency agent traces while sampling routine fast completions at 5-10%.
