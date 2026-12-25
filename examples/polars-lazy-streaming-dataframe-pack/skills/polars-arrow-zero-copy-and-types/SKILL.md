---
name: polars-arrow-zero-copy-and-types
description: Prevent silent copies and type mismatches when exchanging Polars DataFrames with Arrow, DuckDB, or PyArrow.
---
# Zero-Copy Arrow Interop & Type Consistency

## Interop & Schema Safety
- Exchange buffers across Polars, PyArrow, and DuckDB via the Arrow C Data Interface (`to_arrow()` / `pl.from_arrow()`) and avoid `to_pandas()` on large tables unless `use_pyarrow_extension_array=True` is set.
- Prefer `pl.Enum(categories)` over ad-hoc `pl.Categorical` when joining or concatenating tables built independently so physical category codes stay globally consistent.
- Normalize all timestamps to explicit UTC (`Datetime('us', 'UTC')`) at ingest and convert to local zones only at presentation boundaries.
