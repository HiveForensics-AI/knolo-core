---
name: canary-revision-upgrades-and-istiod-ha
description: Upgrade Istio versions across production clusters without data-plane disruption.
---
# Canary Revision Control-Plane Upgrades & istiod HA

## Operational Guidance
- Install new Istio control-plane versions side-by-side via revision tags (istioctl install --set revision=...), relabel canary namespaces first, and verify xDS push latency before migrating prod.
- Run istiod with >=2 replicas, PodDisruptionBudget, and HPA driven by CPU/memory so xDS pushes remain sub-second during pod churn.
