---
name: native-database-hooks-and-monitoring-pings
description: Use borgmatic's built-in postgresql_databases/mysql_databases hooks and Healthchecks/Prometheus alerting.
---
# Consistent Database Hooks & Dead-Man's-Switch Alerting

## Operational Guidance
- Configure borgmatic's native postgresql_databases, mysql_databases, or sqlite_databases hooks (which stream dumps cleanly into Borg without filling local temp disks) instead of backing up raw live database files.
- Wire borgmatic monitoring hooks (healthchecks, ntfy, pagerduty, or cronitor) on start/finish/fail states so silent cron failures trigger alerts within hours.
