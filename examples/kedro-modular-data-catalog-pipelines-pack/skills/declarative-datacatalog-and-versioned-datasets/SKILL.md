---
name: declarative-datacatalog-and-versioned-datasets
description: Keep all I/O out of Kedro nodes via catalog.yml datasets with explicit versioned: true on key outputs.
---
# Pure Node Functions & Versioned DataCatalog Hygiene

## Operational Guidance
- Keep Kedro node functions completely free of hardcoded file paths, S3 URLs, or database connections; route every input and output through conf/base/catalog.yml datasets so unit tests pass plain DataFrames in memory.
- Enable versioned: true on trained models and curated feature tables in catalog.yml so Kedro writes immutable timestamped artifacts and prevents accidental overwrites.
