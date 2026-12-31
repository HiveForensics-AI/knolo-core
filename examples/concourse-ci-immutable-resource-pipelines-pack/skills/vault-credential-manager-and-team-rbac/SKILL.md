---
name: vault-credential-manager-and-team-rbac
description: Back Concourse ((var)) lookups with HashiCorp Vault per-team paths and OIDC RBAC roles.
---
# Vault Per-Team Secret Paths & Concourse RBAC Isolation

## Operational Guidance
- Store all pipeline credentials in HashiCorp Vault under /concourse/<team>/<pipeline> paths using AppRole/Kubernetes auth instead of passing static -v secrets in fly set-pipeline scripts.
- Map OIDC IdP groups to Concourse team roles (owner, member, pipeline-operator, viewer) and keep the main team restricted to platform administrators.
