---
name: shopify-token-scopes-and-reconciliation
description: Keep Shopify apps secure and inventory accurate by requesting minimal OAuth scopes, encrypting shop access tokens, and running hourly missed-webhook sweeps.
---
# Security & Data Reconciliation

## Operations
- Request only the narrowest required OAuth scopes (e.g. `read_orders`, `write_inventory`) and encrypt per-shop offline access tokens at rest via KMS.
- Never rely 100% on webhooks for financial or fulfillment completeness: run a lightweight periodic reconciliation sweep (`updated_at:>=...`) every 15–60 minutes to catch any dropped or delayed events.
- Always check `userErrors` arrays inside every GraphQL mutation response (GraphQL returns HTTP `200 OK` even when business validation fails!).
