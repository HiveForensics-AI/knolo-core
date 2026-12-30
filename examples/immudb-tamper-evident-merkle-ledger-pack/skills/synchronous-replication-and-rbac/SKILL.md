---
name: synchronous-replication-and-rbac
description: Configure immudb primary-replica replication with sync acks and least-privilege per-database users.
---
# Synchronous Ledger Replication & Per-Database RBAC

## Operational Guidance
- Enable replication with sync-acks=1 on critical compliance ledgers so primary commits wait for at least one follower persistence acknowledgment before returning a signed receipt to callers.
- Provision distinct read-only auditor accounts and append-only writer accounts per immudb database, rotating the initial sysadmin password immediately and serving gRPC/HTTP strictly over TLS.
