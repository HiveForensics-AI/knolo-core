---
name: process-discovery-and-kernel-capabilities
description: Scope Beyla eBPF instrumentation to explicit ports/executables with minimal Linux capabilities.
---
# Targeted eBPF Process Discovery & Least-Privilege Capabilities

## Operational Guidance
- Scope Beyla discovery.services explicitly by Kubernetes namespace, label selector, or executable regex rather than instrumenting every system daemon on the host.
- Grant only the required Linux capabilities (CAP_BPF, CAP_PERFMON, CAP_SYS_PTRACE, CAP_NET_RAW for network metrics) instead of full privileged=true wherever the node kernel supports split eBPF capabilities.
