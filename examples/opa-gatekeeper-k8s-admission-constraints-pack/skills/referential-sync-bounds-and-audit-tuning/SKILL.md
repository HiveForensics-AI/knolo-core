---
name: referential-sync-bounds-and-audit-tuning
description: Bound Gatekeeper synced referential resources and audit intervals to keep controller memory predictable.
---
# Bounded Referential Sync Cache & Audit Controller Tuning

## Operational Guidance
- Sync only the minimal Kubernetes GVKs required for referential policies (for example Ingress or Service for unique-hostname checks) in Gatekeeper Config.spec.sync.syncOnly so the webhook cache does not mirror giant ConfigMaps or Secrets into RAM.
- Run separate Gatekeeper audit and controller-manager Deployments with dedicated memory limits and Prometheus alerts on gatekeeper_violations and webhook request duration p99.
