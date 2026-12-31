---
name: pem-memory-budget-and-kernel-compatibility
description: Cap Pixie Edge Module (PEM) ring-buffer memory per node and verify Linux kernel BTF/eBPF prerequisites.
---
# PEM Ring-Buffer Memory Sizing & Kernel BTF Readiness

## Operational Guidance
- Set PX_MEMORY_LIMIT_MB (typically 1-2 GiB depending on node size) explicitly on Pixie Vizier PEM DaemonSets so in-memory eBPF telemetry tables remain strictly bounded and never trigger node memory pressure.
- Verify Linux kernel 4.14+ (preferably 5.8+ with BTF enabled) across node pools and monitor PEM pod restarts and lost perf-buffer event counters after node OS upgrades.
