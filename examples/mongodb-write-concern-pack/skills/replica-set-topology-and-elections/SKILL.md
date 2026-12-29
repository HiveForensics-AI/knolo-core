# Replica Set Topology, Arbiters, and Oplog Sizing

Replica set availability depends on maintaining a strict majority (`floor(N/2) + 1`) of voting members across failure domains.

## Topology best practices

- Always deploy an **odd** number of voting data-bearing nodes (3 or 5) distributed across distinct availability zones (never 2 nodes, because losing 1 loses majority and renders the remaining node read-only!).
- Avoid Primary-Secondary-Arbiter (PSA) topologies in production: when the single secondary goes down for maintenance or disk failure, a PSA cluster CANNOT satisfy `w: "majority"` (only 1 data-bearing node is up out of 2), causing WiredTiger cache pressure to spike until the primary stalls!
- Size the **oplog** (`oplogSizeMB` / `storage.oplog.minRetentionHours`) to hold at least 24–72 hours of peak write volume so a secondary offline for maintenance or hardware replacement can catch up via incremental oplog sync instead of forcing an expensive full initial sync.
