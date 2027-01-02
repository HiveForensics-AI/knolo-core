---
name: postgis-geometry-validity-and-topology
description: Stop GEOS TopologyException crashes in PostGIS by validating user polygons on ingest and clustering tables spatially.
---
# Geometry Validity & Spatial Table Maintenance

## Data Integrity
- Validate all externally ingested polygons with `ST_IsValid(geom)` and repair self-intersections deterministically via `ST_MakeValid(geom)` plus `ST_CollectionExtract(..., 3)` before storing.
- Enforce a `CHECK (ST_IsValid(geom) AND NOT ST_IsEmpty(geom))` constraint on polygon tables to prevent runtime `GEOSIntersects: TopologyException` query failures.
- Periodically run `CLUSTER tbl USING idx_tbl_geom` (or `pg_repack`) on read-heavy static spatial layers to maximize page locality.
