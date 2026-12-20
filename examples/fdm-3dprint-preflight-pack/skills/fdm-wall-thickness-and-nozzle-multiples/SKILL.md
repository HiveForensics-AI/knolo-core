---
name: fdm-wall-thickness-and-nozzle-multiples
description: Size thin walls and load-bearing shells to integer multiples of nozzle extrusion width.
---

# fdm-wall-thickness-and-nozzle-multiples

Walls narrower than two extrusion lines leave unprinted gaps or fragile single
shells; non-integer wall widths force short gap-fill zigzags that cause
vibration ringing and slow print times.

## Rule

Size every structural wall as an integer multiple of the slicer line width
`w` (default `w = 0.42 mm` for a `0.40 mm` nozzle):

- **Minimum printable wall**: `>= 2 * nozzleDiameterMm` (`0.80 mm` absolute
  floor for decorative features on a `0.40 mm` nozzle).
- **Minimum structural wall**: `>= 1.60 mm` (four perimeters at `0.42 mm` or
  three perimeters plus clean core) for clips, stands, and enclosures.
- **Load-bearing brackets and mounts**: `>= 2.40 mm` wall thickness with at
  least **4 wall loops** and `>= 20%` gyroid or cubic infill; adding wall
  loops increases bending stiffness far more than raising infill density.
- Keep **minimum embossed text stroke width** at `>= 0.80 mm` horizontally
  and `>= 0.60 mm` relief depth so top-surface lettering stays legible.

## Check

Reject any structural FDM job with `minWallThicknessMm < 2 * nozzleDiameterMm`.
Warn when `minWallThicknessMm < 1.6` for a `0.4 mm` nozzle structural part.

## Failure signature

Missing thin ribs in the slicer preview, delamination between inner and outer
shells, brittle snap tabs breaking on first insertion, or loud rapid
back-and-forth gap-fill jitter during printing.
