---
name: cloud-wal-shipping-and-automated-recover
description: Ship Barman backups to immutable S3 via barman-cloud and validate PITR restores on isolated hosts.
---
# Off-Site barman-cloud Shipping & Automated PITR Drills

## Operational Guidance
- Mirror completed backups and WAL streams to an isolated object-storage bucket via barman-cloud-backup and barman-cloud-wal-archive with bucket object-lock retention for ransomware resilience.
- Schedule automated barman recover --target-time ... drills onto a staging instance and run SQL row-count/checksum verification queries to prove end-to-end RTO and RPO compliance.
