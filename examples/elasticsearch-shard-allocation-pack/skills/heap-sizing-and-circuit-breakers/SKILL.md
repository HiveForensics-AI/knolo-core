# JVM Heap Sizing (<= 31 GiB), Page Cache, and Circuit Breakers

Allocating 90% of host RAM to the Elasticsearch JVM heap STARVES Lucene, because Lucene relies heavily on the Linux OS filesystem page cache (`mmap`) for inverted-index and doc-values reads!

## Memory and query stability rules

- Size JVM heap (`-Xms` == `-Xmx`) to **<= 50% of host RAM** AND strictly **below the Compressed OOPs threshold (~31 GiB, typically `30g` or `31g`)**: crossing 32 GiB expands every Java object pointer from 32 bits to 64 bits, actually REDUCING usable object capacity until ~48 GiB!
- Never disable or recklessly raise `indices.breaker.total.limit` (`95%` real-memory circuit breaker): `circuit_breaking_exception` is protecting the node from a fatal JVM OOM crash — fix the offending query (unbounded `terms` aggregation cardinality, deep `from + size` pagination instead of `search_after` / PIT, leading `*wildcard*` queries, or `fielddata` enabled on `text` fields!).
- Keep dedicated eligible master nodes (`node.roles: [master]`, 3 nodes) isolated from heavy indexing/search data nodes so a search OOM never disrupts cluster state consensus.
