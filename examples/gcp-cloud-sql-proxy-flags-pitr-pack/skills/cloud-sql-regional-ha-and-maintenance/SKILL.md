---
name: cloud-sql-regional-ha-and-maintenance
description: Survive Google Cloud SQL patches and zone outages cleanly using REGIONAL HA, explicit maintenance windows, and staggered staging-before-prod update tracks.
---
# Regional HA & Maintenance Control

## Availability Discipline
- Set `availability_type = REGIONAL` on every production Cloud SQL instance so synchronous standby replication enables automatic zone failover, and rehearse `gcloud sql instances failover` quarterly to measure real application reconnect times.
- Configure explicit `maintenance_window` off-peak hours and assign `maintenance_version` / update tracks (`maintenance_update_track: week2` for staging, `week5` for prod) so Google patches staging weeks before production.
- Remember changing static database flags (`max_connections`, `shared_buffers`) triggers an instance restart—schedule flag changes during maintenance windows.
