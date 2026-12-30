---
name: kubernetes-operator-and-rollout-reloads
description: Sync Doppler secrets via the Doppler Kubernetes Operator with managedSecret scoping and controlled reloads.
---
# Doppler Kubernetes Operator Sync & Graceful Pod Reloads

## Operational Guidance
- Use DopplerSecret CRDs managed by the Doppler Kubernetes Operator to sync encrypted Kubernetes Secrets per namespace, pairing PodDisruptionBudgets with reloader/operator annotations so secret rotations trigger zero-downtime rolling updates.
- Keep service-token Kubernetes Secrets stored strictly in the operator namespace (doppler-operator-system) with tight RBAC so application pods only see the synced runtime Secret, never the Doppler API token.
