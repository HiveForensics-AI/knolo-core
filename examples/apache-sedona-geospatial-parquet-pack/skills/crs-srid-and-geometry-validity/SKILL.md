---
name: crs-srid-and-geometry-validity
description: Prevent silent degree-vs-meter errors and self-intersection crashes across EPSG:4326 and projected CRSs.
---
# CRS/SRID Normalization, ST_MakeValid & Planar vs Geodesic Units

## Geometric & Coordinate Hygiene
- Never pass meters directly to planar `ST_Buffer` or `ST_Distance` on `EPSG:4326` lon/lat geometries; use `ST_DistanceSphere`/`ST_DistanceSpheroid` or project to an equal-area/UTM CRS via `ST_Transform` first.
- Run `ST_MakeValid` on ingested third-party polygons and standardize axis order (`lon, lat`) explicitly to avoid flipped hemisphere joins.
