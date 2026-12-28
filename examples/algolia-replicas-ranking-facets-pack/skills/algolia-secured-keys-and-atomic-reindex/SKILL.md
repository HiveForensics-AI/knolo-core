---
name: algolia-secured-keys-and-atomic-reindex
description: Isolate multi-tenant Algolia indices securely using HMAC Secured API Keys and rebuild indices with zero downtime via moveIndex.
---
# Multi-Tenant Security & Zero-Downtime Reindex

## Security & Indexing
- Never ship the Admin API key to browsers; for multi-tenant search, mint short-lived **Secured API Keys** (`generateSecuredApiKey`) on your backend embedding immutable `filters: 'tenant_id:acme'` and `validUntil` timestamps.
- For full schema/catalog rebuilds, index into a temporary index (`products_tmp`), copy settings/synonyms/rules, verify record count, then atomically swap via `moveIndex('products_tmp', 'products')` so live search never sees an empty or partial catalog.
- Use `partialUpdateObjects` / batched `saveObjects` (1,000–5,000 records per batch) and trim record sizes well below the `10 KB` plan limit.
