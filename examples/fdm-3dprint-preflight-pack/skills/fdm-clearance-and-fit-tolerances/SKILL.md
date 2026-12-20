---
name: fdm-clearance-and-fit-tolerances
description: Apply radial clearance, print-in-place hinge gaps, and vertical hole compensation for mating FDM parts.
---

# fdm-clearance-and-fit-tolerances

Nominal zero-clearance CAD assemblies fuse solid on FDM printers because
extruded filaments expand slightly outward and polygonal STL chords shrink
internal cylindrical diameters.

## Rule

Apply functional radial clearance per side based on intended joint motion
(assuming a calibrated `0.4 mm` nozzle):

| Fit class                 | Radial clearance (mm) | Typical use                              |
| ------------------------- | --------------------- | ---------------------------------------- |
| Tight press fit           | `0.05 - 0.10`         | Magnet pockets, captive nuts, dowel pins |
| Snug friction fit         | `0.15 - 0.20`         | Removable lids, snap-fit enclosures      |
| Free sliding / rotating   | `0.25 - 0.30`         | Drawers, rail sliders, telescoping parts |
| Print-in-place mechanism  | `0.35 - 0.45`         | Hinges, captive bearings, articulated    |

- Compensate **vertical cylindrical holes** by adding `+0.15 mm` to `+0.25 mm`
  to nominal diameter (or use `>= 48` polygon segments when exporting STL) so
  M3/M4 hardware threads cleanly.
- Use **teardrop profiles** (45-degree peaked crowns) on horizontal screw holes
  larger than `5 mm` to keep concentric fit without internal supports.

## Check

Flag `REJECT` when a multi-part or print-in-place job declares
`matingClearanceMm < 0.15` for sliding assemblies or `< 0.30` for
print-in-place hinges. Flag `WARN` for tight press fits below `0.05 mm`.

## Failure signature

Mating shafts cannot enter bores without sanding, print-in-place hinges fuse
permanently on the first layer, or lids crack along layer lines when forced
shut. Increase clearance in CAD rather than dialing down extrusion flow.
