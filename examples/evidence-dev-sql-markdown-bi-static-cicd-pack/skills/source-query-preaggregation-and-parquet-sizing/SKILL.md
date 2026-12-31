---
name: source-query-preaggregation-and-parquet-sizing
description: Keep Evidence.dev source SQL queries aggregated to dashboard grain so browser DuckDB-WASM stays sub-second.
---
# Source Query Grain Sizing & Fast DuckDB-WASM Loads

## Operational Guidance
- Write source queries under sources/<name>/*.sql at the exact analytical grain needed by pages rather than dumping raw multi-million-row event tables into static Parquet bundles, keeping browser DuckDB-WASM memory low and page loads instant.
- Run npm run sources && npm run build in CI on pull requests so broken SQL references, missing columns, or invalid Svelte/Markdown components fail before merge.
