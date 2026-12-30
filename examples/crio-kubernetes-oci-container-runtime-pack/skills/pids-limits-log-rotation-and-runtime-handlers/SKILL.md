---
name: pids-limits-log-rotation-and-runtime-handlers
description: Bound per-container pids_limit, log_size_max, and isolated kata/crun RuntimeClass handlers in CRI-O.
---
# Container Pids/Log Guardrails & Multi-Runtime Handlers

## Operational Guidance
- Set conservative default pids_limit (e.g. 2048-4096) and log_size_max in CRI-O so a fork-bombing or log-spamming pod cannot starve host PID tables or fill /var/log/pods.
- Register specialized OCI runtime handlers (crun default, kata or runsc for untrusted workloads) in crio.conf.d and expose them declaratively via Kubernetes RuntimeClass objects.
