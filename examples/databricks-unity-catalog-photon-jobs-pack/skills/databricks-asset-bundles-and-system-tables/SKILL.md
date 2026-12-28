---
name: databricks-asset-bundles-and-system-tables
description: Deploy Databricks jobs reliably via Asset Bundles in Git and audit DBU spend and query bottlenecks continuously using system.billing.usage.
---
# CI/CD Bundles & System Tables Observability

## Operations
- Package notebooks, Python wheels, Delta Live Tables, and Workflows as **Databricks Asset Bundles (`databricks.yml`)** validated (`databricks bundle validate`) and deployed across `dev` -> `staging` -> `prod` from CI.
- Query `system.billing.usage`, `system.access.audit`, and `system.query.history` automatically to alert on anomalous DBU spikes, zombie clusters, and slow SQL Warehouse queries.
- Use **Serverless SQL Warehouses** with aggressive auto-stop (`5–10m`) for BI/dbt queries rather than leaving Classic SQL Warehouses running overnight.
