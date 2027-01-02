# Dictionary Encoding, Compression & Page Statistics

## Encoding & Compression Defaults
- Use `ZSTD` (level 1–3) over `SNAPPY` for cold/analytical storage to cut file size 25–40% while maintaining fast decompression, or `SNAPPY` / `LZ4_RAW` for ultra-low-latency streaming reads.
- High-cardinality columns (UUIDs, SHA-256 digests, free-form JSON) overflow dictionary pages and trigger silent fallback to `PLAIN` encoding; disable dictionary encoding explicitly on known unique-ID columns to save writer memory and CPU.
- Enable Parquet Page Index (ColumnIndex + OffsetIndex) so readers skip individual data pages within a row group rather than scanning full 128 MB row groups.
