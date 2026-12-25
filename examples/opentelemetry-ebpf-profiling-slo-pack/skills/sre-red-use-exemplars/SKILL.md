---
name: sre-red-use-exemplars
description: Covering request services with RED, infrastructure resources with USE, and linking latency spikes via OpenMetrics exemplars.
---

# RED/USE Golden Signals & Metrics-to-Traces Exemplar Correlation

## Fast Incident Triage
- Instrument every request-driven service with **RED** (Rate, Errors, Duration histograms) and every underlying resource (CPU, memory, disk, network, DB pools) with **USE** (Utilization, Saturation, Errors).
- Emit OpenMetrics **Exemplars** carrying `trace_id` on histogram observations so on-call engineers jump in one click from a p99 latency dashboard spike directly to a slow distributed trace.
