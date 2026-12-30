---
name: global-services-and-local-affinity
description: Expose multi-cluster services with service.cilium.io/global=true and affinity=local for zero cross-region latency.
---
# Global Services with Local Affinity & Automatic Failover

## Operational Guidance
- Annotate multi-cluster Kubernetes Services with service.cilium.io/global: "true" and service.cilium.io/affinity: "local" so normal traffic stays inside the local cluster while failing over automatically to remote cluster endpoints only when local pods are unhealthy.
- Keep service.cilium.io/shared: "false" on local-only stateful backends when consuming a remote cluster's global service without accidentally advertising local endpoints back.
