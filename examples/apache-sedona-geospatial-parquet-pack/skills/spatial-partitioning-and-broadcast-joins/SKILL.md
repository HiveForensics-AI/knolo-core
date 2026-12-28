---
name: spatial-partitioning-and-broadcast-joins
description: Avoid Cartesian spatial joins in Apache Sedona using KDBTree partitioning and indexed range/distance predicates.
---
# Sedona Spatial Joins, KDBTree Partitioning & Broadcast Thresholds

## High-Speed Spatial Joins
- Verify via `EXPLAIN` that `sedona` executes `RangeJoin` or `BroadcastIndexJoin` instead of `BroadcastNestedLoopJoin`; register `SedonaContext` before building DataFrames so Catalyst spatial rules activate.
- Use `KDBTREE` spatial partitioning for skewed urban point-in-polygon joins and call `ST_SubDivideExplode` on giant multi-vertex coastlines/polygons so bounding-box checks stay tight.
