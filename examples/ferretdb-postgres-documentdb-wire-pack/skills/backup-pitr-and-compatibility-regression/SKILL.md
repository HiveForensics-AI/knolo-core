---
name: backup-pitr-and-compatibility-regression
description: Leverage standard PostgreSQL pgBackRest PITR backups and wire-protocol integration suites for FerretDB.
---
# PostgreSQL PITR Backups & Wire-Protocol Regression Checks

## Operational Guidance
- Back up FerretDB state using native PostgreSQL WAL archiving (pgBackRest or WAL-G) instead of slow logical mongodump exports so recovery time and point-in-time precision scale cleanly.
- Gate FerretDB minor upgrades with an automated driver smoke suite covering transactions, compound indexes, TTL indexes, and text search used by production microservices.
