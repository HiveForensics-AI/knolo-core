---
name: alloydb-auth-proxy-iam-and-pitr
description: Eliminate static database passwords and public IP exposure on AlloyDB using Private Services Access, IAM authentication, and continuous PITR verification.
---
# Zero-Password IAM Auth & Recovery

## Security & Recovery
- Keep AlloyDB strictly on Private Services Access / Private Service Connect (no public IP) and connect via the **AlloyDB Auth Proxy** or official AlloyDB Language Connectors with **IAM Database Authentication** (`alloydb.iam_authentication = on`).
- Enable Continuous Backup & Point-in-Time Recovery (default 14 days, extendable to 35 days) plus scheduled cross-region backups or secondary clusters for regional DR.
- Monitor AlloyDB System Insights / Query Insights for top CPU queries, lock waits, and vacuum progress.
