---
name: overload-manager-and-drain-sequence
description: Prevent proxy OOM kills and mid-request resets during pod termination.
---
# Overload Manager Heap Guardrails & Graceful Drain Sequence

## Operational Guidance
- Enable Envoy overload_manager with shrink_heap and stop_accepting_requests actions tied to fixed_heap thresholds below container memory limits.
- Use preStop hooks calling /healthcheck/fail and wait longer than kube-proxy endpoint propagation before sending SIGTERM.
