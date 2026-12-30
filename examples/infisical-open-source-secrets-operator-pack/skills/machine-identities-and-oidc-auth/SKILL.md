---
name: machine-identities-and-oidc-auth
description: Replace legacy service tokens with Infisical Machine Identities using Kubernetes/AWS/OIDC auth and narrow RBAC.
---
# Infisical Machine Identities & Short-Lived OIDC Auth

## Operational Guidance
- Authenticate CI pipelines and Kubernetes workloads to Infisical using Machine Identities bound to native Kubernetes ServiceAccount JWTs or AWS/GCP/GitHub OIDC rather than long-lived static service tokens.
- Scope each Machine Identity to an explicit project, environment (dev/staging/prod), and secret folder path (/payments-api) with read-only permissions so one compromised service cannot enumerate sibling app secrets.
