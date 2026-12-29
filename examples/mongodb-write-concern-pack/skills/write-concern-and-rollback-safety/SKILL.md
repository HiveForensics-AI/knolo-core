# Write Concern (`w: "majority"`, `j: true`) and Rollback Prevention

When a MongoDB replica set primary accepts a write with `w: 1` and crashes or partitions BEFORE replicating that oplog entry to a majority of voting nodes, the newly elected primary does NOT have that write — when the old primary rejoins, it **rolls back** the acknowledged write!

## Durability invariants for critical data

- Use `w: "majority"` (the default in MongoDB 5.0+ for most topologies, except PSA 3-node topologies with an arbiter!) on every write whose loss would break application correctness or financial consistency.
- Pair `w: "majority"` with `j: true` (journal flush) when you need crash survival even if ALL replica-set members lose power simultaneously; verify `writeConcernMajorityJournalDefault` on the replica set config.
- Set explicit `wtimeout` ONLY when your client knows how to treat a `WriteConcernError` (error code `64`) as **ambiguous** (the write succeeded on the primary and may still propagate to majority!) — NEVER assume a `wtimeout` error means the write did not happen!
