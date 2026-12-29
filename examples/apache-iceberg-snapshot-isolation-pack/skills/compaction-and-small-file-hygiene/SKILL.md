# Data File Compaction, Sorting, and Manifest Hygiene

Streaming writers (Flink, Kafka Connect, Spark Structured Streaming) committing every 1–5 minutes produce tens of thousands of tiny 50 KB Parquet files and thousands of small Avro manifests, crushing query planning and S3 `GET` throughput.

## Target maintenance procedures

- Run `rewrite_data_files` (binpack for fast append compaction; `sort` / Z-order clustering on primary filter predicates for analytical scan pruning) targeting **128 MB–512 MB** Parquet files (`target-file-size-bytes`).
- Run `rewrite_manifests` periodically so metadata planning reads a handful of ~8 MB manifest files instead of thousands of tiny single-file manifests.
- Align write distribution (`write.distribution-mode = hash` or `range`) and table sort orders (`ALTER TABLE ... WRITE ORDERED BY ...`) so newly ingested files arrive already well-clustered with tight min/max column statistics in manifests!
