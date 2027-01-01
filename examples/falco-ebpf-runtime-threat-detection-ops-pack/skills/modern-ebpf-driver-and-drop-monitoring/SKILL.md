---
name: modern-ebpf-driver-and-drop-monitoring
description: Detect container escapes and shell spawns without kernel module fragility.
---
# Modern CO-RE eBPF Driver & Syscall Ring-Buffer Sizing

## Operational Guidance
- Run Falco with engine.kind: modern_ebpf (CO-RE) on Linux 5.8+ kernels to eliminate per-kernel-header compilation and driver crashes.
- Monitor falco_kernel_side_event_drops and increase cpus_for_each_buffer or syscall_buf_size_preset if bursty workloads drop events.
