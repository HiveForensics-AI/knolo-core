---
name: fdm-overhang-and-bridge-limits
description: Enforce support-free overhang angles, stepover geometry, and bridge spans before slicing FDM models.
---

# fdm-overhang-and-bridge-limits

Unsupported overhangs fail when each successive extruded perimeter lacks enough
horizontal overlap with the layer below. Checking stepover geometry before
slicing prevents sagging surfaces, curling edges, and wasted filament.

## Rule

Compute maximum support-free overhang angle from line width `w` and layer
height `h`:

- Keep unsupported planar overhangs at or below **45 degrees** from vertical
  when printing at standard `0.20 mm` layers with a `0.42 mm` extrusion width.
- Require at least **50 percent line overlap** for reliable surface quality:
  `stepover = h * tan(angle_deg)` must satisfy `stepover <= 0.50 * w`.
- Reduce layer height to `0.12 mm` or `0.16 mm` to extend safe overhang angle
  up to **55 degrees** without supports (smaller `h` increases horizontal
  overlap per layer).
- Cap unsupported straight **bridges at 25 mm** for PLA/PETG with full part
  cooling; above 25 mm, add intermediate ribs, split the part, or enable
  supports.
- Replace bottom-edge fillets with **45-degree bottom chamfers**; tangent
  fillets start near 75–85 degrees from vertical and curl off the build plate.

## Check

```json
{
  "maxOverhangDeg": 45,
  "maxBridgeMm": 25,
  "minLineOverlapRatio": 0.5
}
```

Reject any support-free job where `overhangDeg > 45` at `layerHeightMm >= 0.20`
or `bridgeSpanMm > 25` without `supportsEnabled: true`.

## Failure signature

Rough drooping loops on undersides, upward corner curling that collides with
the nozzle mid-print, or stringy sagging underneath horizontal ceilings. Fix
the CAD geometry with a 45-degree chamfer or teardrop top on horizontal holes
before enabling tree supports.
