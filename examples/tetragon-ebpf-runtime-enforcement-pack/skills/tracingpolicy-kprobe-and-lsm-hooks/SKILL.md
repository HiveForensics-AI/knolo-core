---
name: tracingpolicy-kprobe-and-lsm-hooks
description: Author minimal-overhead Tetragon TracingPolicies with kernel-side argument filters before emitting user-space events.
---
# Kernel-Side Filtering in Tetragon TracingPolicies

## Operational Guidance
- Filter by `matchPIDs` (`isNamespacePID: true`), `matchBinaries`, and `matchArgs` inside the eBPF program rather than shipping unfiltered `sys_openat` or `tcp_connect` streams to user space, avoiding ring-buffer drops.
- Prefer `TracingPolicyNamespaced` for tenant workloads and start every new rule in audit-only mode (`Post` action without `Sigkill`) for 48 hours to baseline legitimate sidecar and init-container behavior.
