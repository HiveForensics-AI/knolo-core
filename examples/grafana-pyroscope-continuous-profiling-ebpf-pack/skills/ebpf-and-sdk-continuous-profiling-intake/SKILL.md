---
name: ebpf-and-sdk-continuous-profiling-intake
description: Collect low-overhead CPU, heap, and goroutine profiles via Grafana Alloy eBPF and language SDKs.
---
# Low-Overhead eBPF & SDK Continuous Profiling Ingestion

## Operational Guidance
- Deploy Grafana Alloy pyroscope.ebpf on Kubernetes worker nodes for zero-instrumentation Go/Rust/C/Python CPU flamegraphs, and add SDK pushers where heap allocation or mutex contention profiles are needed.
- Bound profile label cardinality to service_name, namespace, and pod/version labels rather than high-cardinality request IDs so Pyroscope ingester memory stays predictable.
