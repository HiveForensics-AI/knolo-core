---
name: icingadb-redis-backend-and-director-imports
description: Migrate from legacy IDO to IcingaDB + Redis + PostgreSQL and drive host inventory from Icinga Director sync rules.
---
# IcingaDB Redis Performance & Director Inventory Automation

## Operational Guidance
- Run IcingaDB backed by dedicated Redis and PostgreSQL/MariaDB instead of legacy IDO for lower write latency, faster Icinga Web 2 filtering, and cleaner history retention pruning.
- Automate host and service lifecycle through Icinga Director Import Sources + Sync Rules (NetBox, AWS/GCP, PuppetDB) so newly provisioned servers enter monitoring with standardized check templates.
