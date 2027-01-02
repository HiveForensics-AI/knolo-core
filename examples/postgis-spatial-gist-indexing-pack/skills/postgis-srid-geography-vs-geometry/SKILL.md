---
name: postgis-srid-geography-vs-geometry
description: Prevent silent meter-vs-degree bugs and index misses by standardizing SRIDs and choosing geography vs projected geometry deliberately.
---
# SRID Consistency & Geography vs Geometry Tradeoffs

## Coordinate System Hygiene
- Declare typed columns (`geometry(Point, 4326)` or `geography(Point, 4326)`) so mixed SRIDs or unexpected MultiPolygons fail at insert time.
- Remember that `ST_DWithin` on `geometry(4326)` measures **degrees**, not meters; use `geography` for global meter-accurate distances or project to an equal-area/local UTM SRID for fast planar operations.
- Transform the query parameter (`ST_Transform(query_pt, 3857)`) rather than wrapping the indexed column in `ST_Transform(col, ...)`, which disables the GiST index.
