---
name: geoparquet-bbox-pruning-and-hilbert
description: Sort GeoParquet tables along space-filling curves so spatial predicates skip 95%+ of row groups.
---
# GeoParquet Hilbert/Geohash Sorting & Row-Group BBox Pushdown

## Columnar Spatial Pruning
- Order GeoParquet files by `ST_GeoHash(geom, 8)` or Hilbert curve index before writing so each Parquet row group covers a compact bounding box and `ST_Intersects` filter pushdown skips irrelevant files.
- Include standard `bbox` struct columns (`xmin, ymin, xmax, ymax`) following GeoParquet 1.1 conventions for cross-engine pruning in DuckDB, Spark, and Trino.
