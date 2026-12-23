# Iceberg Metadata Tree and Atomic Catalog Commits

Apache Iceberg achieves ACID snapshot isolation on immutable object storage (S3/GCS/ADLS) via a 4-level immutable tree swapped atomically through a catalog Compare-And-Swap (CAS) pointer update.

## Four immutable layers

1. **Catalog pointer**: maps `namespace.table` to the exact current `metadata.json` URI (backed by an atomic transactional catalog such as Nessie, REST Catalog, Glue conditional writes, JDBC, or DynamoDB — NEVER rely on raw Hadoop filesystem rename on S3!).
2. **Table metadata (`vN.metadata.json`)**: stores schema history, partition specs, sort orders, snapshot log, and `current-snapshot-id`.
3. **Manifest list (`snap-*.avro`)**: lists manifest files belonging to one snapshot along with partition-level min/max bounds for fast partition pruning.
4. **Manifest files (`*.avro`)**: list individual Parquet/ORC/Avro data files and delete files plus per-column lower/upper bounds, null counts, and record counts used for file-level data skipping!

## Optimistic Concurrency Control (OCC)

- Writers write new data files and manifests optimistically, then request an atomic CAS swap `expected_metadata == current_metadata`; if a concurrent writer committed first, Iceberg validates whether conflicting files touched the same partition/filter predicate (serializable vs snapshot isolation) and retries metadata merge cleanly or fails fast!
