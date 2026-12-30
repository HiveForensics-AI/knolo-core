---
name: badger-cache-and-dql-index-hygiene
description: Size Dgraph Alpha --cache total-mb, Badger vlog compression, and selective DQL/GraphQL predicate indexes.
---
# Alpha Cache Sizing & Selective Predicate Indexing

## Operational Guidance
- Set Dgraph Alpha --cache size-mb explicitly to 50-60% of container memory (leaving headroom for Go heap and mmap/Badger tables) to prevent sudden OOM kills during large DQL fanout traversals.
- Attach @index directives (exact, hash, term, trigram) only to predicates actually queried as root functions, and paginate deep GraphQL/DQL edges with first/offset or cursor arguments.
