---
name: sidecar-deployment-and-decision-audit-logs
description: Deploy Cerbos PDPs as low-latency sidecars or local DaemonSets with structured decision audit logging.
---
# Sub-Millisecond Sidecar PDPs & Compliance Decision Logs

## Operational Guidance
- Run stateless Cerbos PDPs as Kubernetes sidecars or per-node services syncing signed/pinned Git policy bundles over HTTPS/S3 so CheckResources calls complete in sub-millisecond local loopback latency.
- Enable Cerbos structured audit logging (audit.enabled=true, decisionLogsEnabled=true) with field exclusion masks for sensitive attributes so every authorization decision is traceable for SOC2/ISO audits.
