---
name: mongodb-replica-write-concern
description: Preventing primary-failover rollbacks using WriteConcernMajority, readConcern majority, and >= 24h oplog retention.
---

# MongoDB WriteConcernMajority, Read Concern & Oplog Window Sizing

## Rollback Prevention
- Enforce `w: "majority"` with `j: true` (WriteConcernMajority) and `readConcern: "majority"` on durable transactional writes/reads so a sudden primary stepdown cannot roll back acknowledged documents.
- Size the replica-set oplog (`storage.oplogMinRetentionHours`) to retain at least 24-72 hours of peak write traffic so a restarted secondary catches up without needing a full initial sync.
