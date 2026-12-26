# Neo4j Autonomous Clustering, Bolt Routing & Causal Bookmarks

## Operational Rules
- Connect application drivers via `neo4j://` or `neo4j+s://` routing URIs rather than direct `bolt://` single-host endpoints so read/write queries automatically follow leadership changes.
- Pass causal bookmarks from write sessions into subsequent read sessions whenever a user must immediately observe their own graph mutations across read replicas.
- Deploy at least three primary Raft members across distinct availability zones and schedule periodic `neo4j-admin database backup` runs from secondary replicas to isolate I/O.
- Keep `db.transaction.timeout` enforced on client-facing databases so stalled transactions do not hold write locks indefinitely.

## Verification Checklist
- Run `SHOW SERVERS` and `SHOW DATABASES` to confirm healthy primary quorum and synced replicas.
- Verify bookmark-chained read-after-write tests pass during a controlled leader switchover.\n