---
name: grafana-provisioning-as-code-and-gitops
description: Eliminate broken dashboards and environment drift in Grafana by provisioning datasources, folders, and dashboards from Git with stable UIDs.
---
# Grafana Provisioning-as-Code

## GitOps Standards
- Provision all production Grafana datasources, folders, dashboards (`dashboards-provisioning` YAML + JSON/Grafonnet/Terraform), and Unified Alerting rules from Git with `allowUiUpdates: false` on Tier-1 folders so staging and prod stay identical.
- Assign explicit stable `uid` strings to every datasource and dashboard so cross-dashboard drilldown links and alert annotations never break across recreates.
- Back multi-replica HA Grafana pods with managed PostgreSQL (never SQLite) and store datasource passwords via environment variable interpolation (`$__env{...}`) or Vault.
