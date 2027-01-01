---
name: project-rbac-and-ace-kubectl-access
description: Keep kubectl access resilient during Rancher maintenance while enforcing project isolation.
---
# Project-Scoped RBAC & Authorized Cluster Endpoint (ACE)

## Operational Guidance
- Enable Authorized Cluster Endpoint (ACE) on downstream RKE2/RKE clusters so operators can still authenticate directly to the Kubernetes API if the Rancher server is down.
- Map OIDC/LDAP groups to Rancher Cluster and Project roles instead of granting cluster-owner privileges to individual user accounts.
