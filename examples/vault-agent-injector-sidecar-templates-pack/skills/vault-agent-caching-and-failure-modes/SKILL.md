---
name: vault-agent-caching-and-failure-modes
description: Protect Vault clusters from pod-restart thundering herds using Vault Agent caching, bounded backoff, and explicit sidecar CPU/memory limits.
---
# Resilience & Cluster Protection

## Operations
- Enable Vault Agent **auto-auth caching** (`agent-cache-enable: "true"`) when applications call Vault's local proxy (`127.0.0.1:8200`) frequently, preventing restart storms from overloading Vault servers.
- Set explicit `agent-limits-cpu`, `agent-limits-mem` (e.g. `128Mi–256Mi`), and `agent-requests-*` annotations on every injected Deployment so cluster autoscalers schedule accurately and sidecars never OOMKill on large templates.
- Configure `exit_after_auth: false` for sidecars and monitor Vault Agent Prometheus metrics (`vault_agent_auth_failure`, `vault_agent_template_render_errors`).
