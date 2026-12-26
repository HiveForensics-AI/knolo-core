---
name: superset-metadata-db-and-asset-gitops
description: Operate Apache Superset reliably with a managed PostgreSQL metadata store, safe SECRET_KEY management, and Git-tracked dashboard promotions.
---
# Metadata DB & Dashboard Promotion Hygiene

## Operations
- Back the Superset metadata store with managed PostgreSQL (never SQLite in production) and run `superset db upgrade` from a single migration job before rolling new web/worker pods.
- Inject a strong `SUPERSET_SECRET_KEY` from KMS/Vault (required to decrypt stored database passwords) and use `superset re-encrypt-secrets` whenever rotating keys.
- Promote mission-critical datasets and dashboards from staging to prod via `superset export-dashboards` / `import-dashboards` in Git rather than manual click-ops.
