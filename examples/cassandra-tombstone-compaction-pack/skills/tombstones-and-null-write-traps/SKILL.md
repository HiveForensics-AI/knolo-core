# Tombstone Accumulation and the Silent `NULL` Insert Trap

In Cassandra's LSM-tree architecture, deletes NEVER erase bytes on disk immediately — they append immutable **tombstone** markers so replicas that were offline do not resurrect deleted data. Reading across > 100,000 tombstones (`tombstone_failure_threshold`) aborts queries with `TombstoneOverwhelmingException` and triggers JVM GC pauses.

## Hidden tombstone generators to eliminate

- **Explicit `NULL` column writes**: executing `INSERT INTO tbl (pk, a, b) VALUES (1, 'x', null)` writes a **cell tombstone** for column `b` on EVERY insert! Always use `UNSET` bound parameters in prepared statements (or omit unset columns) instead of binding `null`!
- **Collection overwrites**: assigning a full `SET`, `LIST`, or `MAP` (`UPDATE tbl SET tags = {'a'}`) writes a range tombstone wiping the entire old collection first — use incremental `tags = tags + {'a'}` or frozen collections (`frozen<set<text>>`) when replacing whole blobs.
- **Queue/inbox anti-pattern**: repeatedly inserting and deleting rows inside the same partition key accumulates millions of tombstones ahead of live rows — NEVER build a FIFO job queue on a Cassandra partition!
