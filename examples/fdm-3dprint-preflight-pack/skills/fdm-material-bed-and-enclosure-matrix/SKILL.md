---
name: fdm-material-bed-and-enclosure-matrix
description: Validate filament nozzle temperature, bed temperature, enclosure requirement, and warping risk by polymer.
---

# fdm-material-bed-and-enclosure-matrix

High-shrinkage engineering polymers warp and detach mid-print when scheduled
on open-frame printers or under-heated build plates, while low-glass-transition
PLA softens inside hot enclosed chambers.

## Rule

Enforce baseline thermal and enclosure bounds per polymer family:

| Material | Nozzle (C)  | Bed (C)    | Enclosure           | Part cooling | Notes                                  |
| -------- | ----------- | ---------- | ------------------- | ------------ | -------------------------------------- |
| `PLA`    | `195 - 220` | `55 - 65`  | Open / vented       | `100%`       | Avoid closed hot chamber (heat creep)  |
| `PETG`   | `230 - 250` | `70 - 85`  | Optional            | `20% - 50%`  | Dry before printing; use release layer |
| `ABS`    | `240 - 270` | `95 - 110` | **Required closed** | `0% - 20%`   | High warp & VOCs; needs filtration     |
| `ASA`    | `245 - 270` | `95 - 110` | **Required closed** | `0% - 20%`   | UV-stable outdoor alternative to ABS   |
| `TPU`    | `215 - 235` | `40 - 60`  | Open / direct drive | `50% - 80%`  | Dry rigorously; cap volumetric speed   |

- Reject `ABS` or `ASA` jobs targeting an open-frame printer (`enclosed: false`)
  or bed temperature below `90 C`.
- Warn on `PLA` jobs when `bedTempC > 70` or `enclosed: true` without top/door
  venting due to extruder heat creep risk.
- For large flat footprints (`footprintMm >= 120`) with sharp 90-degree bottom
  corners, require a `5 - 8 mm` brim or corner mouse-ears to stop lift-off.

## Check

Verify `material`, `bedTempC`, `nozzleTempC`, and `enclosed` against the table
before dispatching G-code to a print farm.

## Failure signature

Corners peeling upward off the PEI sheet within the first 20 layers, horizontal
layer-splitting cracks halfway up tall ABS walls, or PLA heat-creep clogs
after 45 minutes inside a sealed chamber.
