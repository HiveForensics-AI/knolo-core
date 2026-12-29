# Pairing `writeConcern` with `readConcern` (`majority`, `linearizable`)

Using `w: "majority"` alone does NOT prevent reading uncommitted/rollable data if queries run with `readConcern: "local"`!

## Exact isolation levels per `readConcern`

- `readConcern: "local"` (default): returns the node's most recent data, which CAN later be rolled back if a primary steps down before majority replication.
- `readConcern: "majority"`: returns ONLY data committed to a majority of voting nodes (guaranteed never to roll back), though a partitioned former primary might still serve slightly stale majority data until it detects step-down.
- `readConcern: "linearizable"`: guarantees reading all majority-committed writes completed before the read started (single-document primary reads only, incurs majority round-trip latency).
- To guarantee **read-your-own-writes** and monotonic reads across primary/secondary hops without paying `linearizable` cost on every query, use MongoDB **Causal Consistency Sessions** (`client.startSession({ causalConsistency: true })`) together with `w: "majority"` and `readConcern: "majority"`.
