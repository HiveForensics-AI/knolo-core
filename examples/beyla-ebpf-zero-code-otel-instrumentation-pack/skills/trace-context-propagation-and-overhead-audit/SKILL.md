---
name: trace-context-propagation-and-overhead-audit
description: Validate W3C traceparent propagation across Go/JVM/Node services and monitor Beyla DaemonSet CPU/RAM.
---
# eBPF Trace Context Continuity & Host Overhead Auditing

## Operational Guidance
- Verify whether target runtimes (Go goroutines, Node async hooks, TLS libraries like OpenSSL/Go crypto/tls) propagate W3C traceparent reliably under Beyla in staging before retiring SDK trace instrumentation.
- Set tight DaemonSet CPU/memory limits on Beyla pods and benchmark p99 request latency under load when enabling both application RED metrics and eBPF network-flow collection simultaneously.
