# Neo4j JVM Heap, Page Cache & Transaction Memory Limits

## Operational Rules
- Size `server.memory.pagecache.size` to hold the active store files plus indexes (plus ~20 percent headroom) so graph traversals stay in memory without OS page faults.
- Keep JVM heap (`server.memory.heap.initial_size` = `max_size`) sized for concurrent transaction state and query execution, leaving sufficient off-heap RAM for page cache and OS buffers.
- Configure `db.memory.transaction.max` and `db.memory.transaction.total.max` so a single runaway analytical traversal terminates cleanly instead of crashing the JVM with OOM.
- Enable slow query logging (`db.logs.query.threshold`) with parameter logging redacted for PII compliance.

## Verification Checklist
- Verify `neo4j-admin server memory-recommendation` aligns with container memory limits.
- Confirm page cache hit ratio exceeds 98 percent under steady read traffic.\n