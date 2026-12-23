# Optimistic Concurrency Control & Schema Evolution

## Preventing ConcurrentAppendException Failures
- Delta Lake uses optimistic concurrency control against `_delta_log`. Partition or cluster concurrent writers onto disjoint predicate ranges and include explicit partition predicates in `MERGE INTO` `ON` clauses so writers do not conflict on overlapping files.
- Use `WriteSerializable` (default) for append/compaction concurrency and upgrade to `Serializable` only when strict read-after-write isolation across concurrent deletes is required.
- Avoid blind `mergeSchema = true` on untrusted ingestion pipelines; validate incoming schema diffs explicitly and enable Column Mapping (`delta.columnMapping.mode = 'name'`) before renaming or dropping columns.\n