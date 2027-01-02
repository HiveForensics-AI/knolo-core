---
name: key-vault-rbac-and-purge-protection
description: Prevent permanent key loss and over-privileged vault access in Azure Key Vault using Azure RBAC, Purge Protection, and least-privilege secret roles.
---
# Azure Key Vault RBAC & Anti-Destruction Controls

## Security Invariants
- Enable **Azure RBAC** (`enableRbacAuthorization: true`) on every `key-vault` instead of legacy Vault Access Policies, granting workloads the narrowest built-in role (`Key Vault Secrets User` or `Key Vault Crypto User`, scoped down to individual secret/key objects where supported) via **Managed Identity**.
- Always enable **Purge Protection** alongside **Soft-Delete** (`90 days` retention) on every production vault—especially vaults holding Customer-Managed Keys (CMKs) for Storage/SQL/Cosmos DB—so neither an accident nor a compromised admin can permanently destroy encryption keys.
- Separate vaults per environment (`dev`, `staging`, `prod`) and region (matching Azure's blast-radius guidance).
