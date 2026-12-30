---
name: kubernetes-operator-sync-and-reloads
description: Sync Infisical secrets cleanly into Kubernetes Secrets via InfisicalSecret CRDs with controlled rollout reloads.
---
# InfisicalSecret Kubernetes Operator Sync & Safe Rollouts

## Operational Guidance
- Configure InfisicalSecret CRDs with sensible resyncInterval (e.g. 60s) and explicit auto-reload annotations only on stateless Deployments that handle graceful SIGTERM draining cleanly.
- Keep Infisical Agent/Operator local cache resilience and health alerts active so a brief control-plane maintenance window does not interrupt running pods reading already-synced Kubernetes Secrets.
