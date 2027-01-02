# Falco Modern CO-RE eBPF Driver & Ring-Buffer Hygiene

## Operational Rules
- Deploy Falco with `engine.kind = modern_ebpf` on Linux kernels >= 5.8 so nodes run portable CO-RE eBPF probes without compiling kernel modules or installing host kernel headers.
- Monitor `falco_kernel_side_evts_drops` and `n_drops_buffer_total` metrics and size `buf_size_preset` / `cpus_for_each_buffer` when high-syscall nodes exhibit ring-buffer event drops.
- Run Falco as a Kubernetes DaemonSet with dedicated CPU/memory requests and limits so a syscall flood on a compromised pod cannot starve node kubelet resources.
- Enable `syscall_event_drops.actions: [log, alert]` so blind spots caused by dropped kernel events are immediately visible to security operations.

## Verification Checklist
- Confirm `falco --version` and startup logs show `modern_ebpf` active with zero driver fallback warnings.
- Verify `n_drops` stays at zero during peak cluster workload benchmarks.\n