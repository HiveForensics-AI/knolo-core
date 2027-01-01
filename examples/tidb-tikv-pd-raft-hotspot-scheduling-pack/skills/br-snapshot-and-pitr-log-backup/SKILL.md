---
name: br-snapshot-and-pitr-log-backup
description: Achieve cluster-consistent point-in-time recovery across TiKV stores.
---
# BR Distributed S3 Snapshots & Continuous PITR Log Backup

## Operational Guidance
- Run br backup full directly from TiKV nodes to S3 with --ratelimit to protect online OLTP IOPS, paired with br log start for continuous change-log streaming.
- Periodically execute br restore into an isolated verification cluster and validate checksums before trusting RPO guarantees.
