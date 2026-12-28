---
name: aks-entra-workload-identity-and-acr
description: Authenticate AKS pods to Azure Key Vault, Storage, and Service Bus cleanly using Microsoft Entra Workload Identity federated tokens and ACR AcrPull RBAC.
---
# Entra Workload Identity & Registry Security

## Zero-Secret Identity
- Enable `oidc_issuer_enabled = true` and `workload_identity_enabled = true` on AKS clusters, binding each Kubernetes `ServiceAccount` to a dedicated User-Assigned Managed Identity via **Federated Identity Credentials** (replacing deprecated `aad-pod-identity` and static client secrets).
- Grant AKS kubelet identity the narrow `AcrPull` role on private Azure Container Registry (ACR) with Private Endpoints so pods pull images without `imagePullSecrets`.
- Enforce **Azure RBAC for Kubernetes Authorization** (`azure_rbac_enabled = true`, `local_account_disabled = true`) so kubectl access follows Entra ID groups and PIM just-in-time elevation.
