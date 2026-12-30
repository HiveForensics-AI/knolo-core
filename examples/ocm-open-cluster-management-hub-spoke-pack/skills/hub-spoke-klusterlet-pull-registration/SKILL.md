---
name: hub-spoke-klusterlet-pull-registration
description: Register spoke clusters via OCM Klusterlet pull agents with short-lived bootstrap tokens and auto-rotated mTLS certs.
---
# OCM Hub-Spoke Pull Registration & Klusterlet Certificate Hygiene

## Operational Guidance
- Join spoke clusters using OCM Klusterlet outbound pull agents (registration-agent + work-agent) with short-lived bootstrap kubeconfigs and explicit Hub CSR approval policies so no spoke admin kubeconfig ever sits on the Hub.
- Organize spokes into ManagedClusterSets bound to team namespaces via ManagedClusterSetBindings so platform teams enforce strict multi-tenant RBAC over which clusters an application team can target.
