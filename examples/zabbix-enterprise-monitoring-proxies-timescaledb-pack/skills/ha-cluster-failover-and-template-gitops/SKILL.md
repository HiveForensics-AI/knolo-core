---
name: ha-cluster-failover-and-template-gitops
description: Configure native Zabbix Server HA nodes and version-control templates, triggers, and preprocessing pipelines.
---
# Native Zabbix Server HA & Declarative Template Governance

## Operational Guidance
- Enable native Zabbix Server HA (HANodeName, NodeAddress) across two or more stateless server nodes backed by HA PostgreSQL so server failures promote a standby automatically within FailoverDelay seconds.
- Export and review Zabbix YAML templates in Git, applying throttling preprocessing (Discard unchanged with heartbeat) on high-frequency SNMP/HTTP items to cut NVPS and database growth.
