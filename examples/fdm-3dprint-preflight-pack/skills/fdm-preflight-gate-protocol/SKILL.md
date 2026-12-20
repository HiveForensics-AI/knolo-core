---
name: fdm-preflight-gate-protocol
description: Evaluate an FDM slicing job spec into deterministic PASS, WARN, or REJECT outcomes with rule citations.
---

# fdm-preflight-gate-protocol

An automated slicing or CAD agent should classify every incoming FDM job
deterministically before consuming printer hours, linking each finding back to
a pinned Knowledge Image rule.

## Rule

Run the five preflight checks in fixed order and aggregate the highest severity:

1. **Overhang & bridge gate** (`fdm-overhang-and-bridge-limits`):
   `REJECT` if `!supportsEnabled` and (`maxOverhangDeg > 45` at
   `layerHeightMm >= 0.20` or `maxBridgeMm > 25`).
2. **Wall thickness gate** (`fdm-wall-thickness-and-nozzle-multiples`):
   `REJECT` if `minWallThicknessMm < 2 * nozzleDiameterMm`; `WARN` if
   `structural` and `minWallThicknessMm < 1.6`.
3. **Clearance gate** (`fdm-clearance-and-fit-tolerances`):
   `REJECT` if `hasMatingParts` and `matingClearanceMm < 0.15` (or `< 0.30`
   when `printInPlace`).
4. **Material & enclosure gate** (`fdm-material-bed-and-enclosure-matrix`):
   `REJECT` if `material` is `ABS`/`ASA` and (`!enclosed` or `bedTempC < 90`);
   `WARN` if `material === "PLA"` and `enclosed` without venting.
5. **Orientation & stability gate** (`fdm-orientation-and-anisotropy`):
   `WARN` if `primaryLoadAxis === "Z"` on a structural part or
   `heightMm / minBaseWidthMm > 4.0` without `brimEnabled`.

Final decision:
- Any `REJECT` finding -> overall `REJECT` (block print dispatch).
- Zero `REJECT` and one or more `WARN` -> overall `WARN` (review recommended).
- Zero `REJECT` and zero `WARN` -> overall `PASS` (ready to slice).

## Check

Every automated decision report should pair each finding with its Knolo query
receipt (`knolo receipt verify` and `knolo receipt cite`). Note that a receipt
proves image integrity, authorization, and query replay — not that physical
printer calibration matches nominal assumptions.
