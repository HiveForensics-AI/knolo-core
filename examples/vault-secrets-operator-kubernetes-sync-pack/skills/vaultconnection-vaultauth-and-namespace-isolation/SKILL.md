---
name: vaultconnection-vaultauth-and-namespace-isolation
description: Scope VSO VaultAuth CRDs per application namespace with dedicated Kubernetes ServiceAccounts and TLS verification.
---
# Per-Namespace VaultAuth Scoping & TLS Verification

## Operational Guidance
- Bind each application namespace to its own VaultAuth CRD referencing a dedicated Kubernetes ServiceAccount and matching Vault/OpenBao role rather than sharing one broad cluster-wide VaultAuth across tenants.
- Configure VaultConnection with explicit caCertSecretRef and skipTLSVerify: false so VSO always verifies the Vault/OpenBao server certificate chain.
