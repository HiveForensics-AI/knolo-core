# Tempo vParquet Blocks, Compaction & Trace Size Caps

## Avoiding Giant-Trace Ingester OOMs
- Use the default `vParquet4` block format with dedicated column encodings for high-value span attributes (`service.name`, `http.status_code`, `tenant.id`) so TraceQL filters push down into Parquet row groups.
- Enforce `max_bytes_per_trace` (e.g. `5MB`–`50MB`) and `max_search_bytes_per_trace` in `overrides` so runaway recursive retry loops creating 500,000-span traces are truncated cleanly instead of OOM-killing Tempo ingesters.
- Run `compactor` with `compaction.block_retention` aligned to compliance SLAs and verify S3 lifecycle rules do not prematurely delete active compacted blocks.\n