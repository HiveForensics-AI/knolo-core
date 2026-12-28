# Apache Sedona Spatial Joins, GeoParquet Partitioning & CRS Safety Knowledge Pack

Original Apache-2.0 engineering runbook covering Apache Sedona R-Tree/QuadTree spatial partitioning, GeoParquet bbox row-group pruning, CRS/SRID normalization, and geometry validation.

## Included Skills
- `spatial-partitioning-and-broadcast-joins` - Sedona Spatial Joins, KDBTree Partitioning & Broadcast Thresholds
- `geoparquet-bbox-pruning-and-hilbert` - GeoParquet Hilbert/Geohash Sorting & Row-Group BBox Pushdown
- `crs-srid-and-geometry-validity` - CRS/SRID Normalization, ST_MakeValid & Planar vs Geodesic Units

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: dc343627d8e6d2c4d07af4be375540e68d8bffe1cdbf52268591e7b945a16e30`)
- Verified `stateRoot`: `sha256-f7a8f84c0ba0ee586dc596d9dff6641d77f747d6158873e4d7939299cd49c79e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-sedona-geospatial-parquet-pack/build.mjs
node examples/apache-sedona-geospatial-parquet-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
