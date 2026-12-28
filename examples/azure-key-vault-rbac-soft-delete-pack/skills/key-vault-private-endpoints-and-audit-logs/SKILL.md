---
name: key-vault-private-endpoints-and-audit-logs
description: Isolate Azure Key Vault network traffic onto Private Endpoints and stream AuditEvent logs to Log Analytics/Sentinel for anomaly detection.
---
# Network Isolation & Audit Trail

## Operations
- Disable public network access (`publicNetworkAccess: Disabled`) and connect AKS/App Service/VMs via Azure **Private Endpoints** (`privatelink.vaultcore.azure.net`), enabling `bypass: AzureServices` only when trusted Azure PaaS CMK integrations require it.
- Stream Key Vault `AuditEvent` logs to Log Analytics / immutable Storage and alert on `SecretList`, `KeyDelete`, `VaultPurge`, or unexpected caller principal IDs.
- Use Key Vault's integrated DigiCert/GlobalSign CA auto-renewal (or ACME automation) for TLS certificates.
