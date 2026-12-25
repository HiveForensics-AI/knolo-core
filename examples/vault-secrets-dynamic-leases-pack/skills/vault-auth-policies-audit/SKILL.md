---
name: vault-auth-policies-audit
description: Hardening Vault Kubernetes/OIDC/AppRole auth, zero-root operations, and fail-closed audit logging.
---

# Vault Auth Methods, Least-Privilege ACL Policies & Audit Devices

## Zero-Root Operations & Audit Guarantees
- Revoke the initial root token immediately after bootstrap; generate temporary root tokens only via Shamir/Recovery quorum for break-glass recovery.
- Authenticate workloads using workload identity (Kubernetes projected service account JWTs with bound_service_account_names and bound_service_account_namespaces, or AWS/GCP/OIDC) rather than static bearer tokens.
- Enable at least two independent audit devices (file + syslog/socket): Vault fails closed on all requests if every enabled audit sink blocks.
