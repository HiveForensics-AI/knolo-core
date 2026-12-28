---
name: key-vault-caching-and-throttling-limits
description: Avoid Azure Key Vault 429 service throttling limits by caching secrets in memory with bounded TTLs and referencing versionless secret URIs for rotation.
---
# Throttling Avoidance & Zero-Downtime Rotation

## Runtime Performance
- Never call `GetSecretAsync` on every incoming HTTP request—Azure Key Vault enforces strict per-vault 10-second transaction limits (`4,000` secret GETs / 10s, fewer for HSM crypto ops); cache secrets in memory with a 15–60 minute TTL (or use AKS Secrets Store CSI Driver / App Configuration) with refresh-on-401 fallback.
- Reference secrets by **versionless URI** (`https://myvault.vault.azure.net/secrets/db-pass`) paired with dual-credential rotation and Event Grid `SecretNearExpiry` / `SecretNewVersionCreated` notifications so apps pick up rotated secrets without code redeploys.
- Set explicit `expiresOn` dates on every secret and certificate so expiration alerts fire 30 days ahead.
