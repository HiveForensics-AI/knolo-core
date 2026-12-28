---
name: databricks-unity-catalog-and-external-locations
description: Centralize lakehouse governance in Databricks Unity Catalog with catalog.schema.table isolation, Managed Tables, and row filters/column masks instead of mount keys.
---
# Unity Catalog Governance & Security

## Data Governance
- Replace legacy `dbfs:/mnt/` mounts and Hive Metastore storage keys with **Unity Catalog** three-level namespaces (`prod_catalog.finance.invoices`) governed by Storage Credentials + External Locations.
- Default to **Unity Catalog Managed Tables** so Databricks automatically manages Delta file layout, `OPTIMIZE`/Liquid Clustering, and `VACUUM` cleanup (`Predictive Optimization`).
- Apply native Unity Catalog **Row Filters** and **Column Masks** for PII/multi-tenant access control and grant privileges strictly to IdP-synced **Groups** (never individual user accounts).
