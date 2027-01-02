---
name: mongodb-wiredtiger-cache-txn
description: Preventing WiredTiger dirty-cache stalls and bounding multi-document transaction duration and oplog footprint.
---

# MongoDB WiredTiger Cache Eviction & Short Multi-Document Transactions

## Cache & Transaction Discipline
- Keep working set (hot indexes + hot documents) inside the WiredTiger cache (`50% * (RAM - 1 GB)`), and alert when dirty cache bytes approach 20% (which forces application threads to stall on eviction).
- Keep multi-document transactions short (< 1s, < 1,000 docs) with explicit `maxTimeMS` and automatic retry loops for `TransientTransactionError` and `UnknownTransactionCommitResult`.
