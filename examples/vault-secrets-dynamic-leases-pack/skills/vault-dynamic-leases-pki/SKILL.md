---
name: vault-dynamic-leases-pki
description: Eliminating static credentials using DynamicLeaseRotation, ephemeral DB roles, and short-lived PKI certificates in Vault.
---

# Vault DynamicLeaseRotation, Database Credentials & Short-Lived PKI

## Dynamic Credentials Over Static Secrets
- Prefer DynamicLeaseRotation via Vault Database, cloud IAM, and PKI secrets engines over long-lived static KV entries: each service instance receives unique credentials tied to a revocable lease.
- Set tight default_ttl (1h-4h) and max_ttl (24h) on database roles and PKI leaf certificates (no_store: true for high-churn leaf certs to prevent Raft storage bloat).
- Monitor vault.expire.num_leases; runaway batch jobs requesting leases without calling /sys/leases/revoke can saturate Vault memory.
