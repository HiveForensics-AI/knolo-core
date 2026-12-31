---
name: sync-mode-and-secret-injection-hygiene
description: Keep live code sync restricted to dev environments and inject runtime secrets via external secret stores.
---
# Dev-Only Sync Mode & Safe Runtime Secret Management

## Operational Guidance
- Restrict Garden sync mode strictly to personal dev environments while keeping staging/CI deployments immutable from built OCI digests.
- Never commit plaintext secrets into *.garden.yml; reference Kubernetes Secrets synced by External Secrets Operator or scoped CI environment variables.
