---
name: postgis-gist-index-and-sargable-predicates
description: Avoid sequential scans in PostGIS by replacing ST_Distance filters with ST_DWithin and using <-> KNN operators.
---
# PostGIS GiST Index Usage & Sargable Spatial Queries

## Query Performance Rules
- Never filter with `WHERE ST_Distance(a.geom, b.geom) < 500` in `postgis` (which bypasses the GiST bounding-box index); always rewrite as `WHERE ST_DWithin(a.geom, b.geom, 500)`.
- Use `ORDER BY geom <-> ST_SetSRID(ST_MakePoint($1, $2), 4326) LIMIT 10` for true index-assisted K-Nearest-Neighbor searches.
- Subdivide huge complex polygons (coastlines, country borders) with `ST_Subdivide(geom, 256)` into an indexed child table so point-in-polygon lookups avoid giant bounding boxes.
