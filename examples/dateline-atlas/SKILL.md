---
name: dateline-atlas
description: Check a point against offline map coverage notices, including boxes that wrap across 180 degrees.
---

# Can the offline map show this point?

Use these three fictional survey notices as a regression fixture. Each notice
covers its whole rectangle. They describe the same map edition and have equal
standing. A point outside a notice says nothing about availability there.

1. Read each box as [west, south, east, north] in degrees. Check latitude
   first. Keep both edges. Sorting the longitudes changes which region you get.
2. When west exceeds east, accept longitudes at least west **or** at most
   east. Otherwise require both bounds. Check both +180 and -180 at the seam.
3. Collect every matching notice. Keep disagreements visible. With no match,
   withhold the answer. An unlisted area may still have tiles.

This exercise uses 2D, non-polar rectangles with inclusive edges. For the
coordinate convention see [RFC 7946, section 5.2](https://www.rfc-editor.org/rfc/rfc7946#section-5.2).
A real dataset's bounding box alone cannot establish point coverage.

## Survey catalog — Mosaic

The eight-degree strip includes both sides of the antimeridian.

```json
{"type":"TileNotice","id":"mosaic","bbox":[176,-12,-176,-6],"available":true}
```

## Delivery desk — Hold

Downloads are on hold for one area that partly overlaps the strip.

```json
{"type":"TileNotice","id":"hold","bbox":[-179,-10,-173,-7],"available":false}
```

## Local archive — Inlet

The archive has one detached rectangle of offline coverage.

```json
{"type":"TileNotice","id":"inlet","bbox":[154,-12,158,-6],"available":true}
```
