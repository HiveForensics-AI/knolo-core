# Gerber, Drill, BOM, and Pick-and-Place Release Gate

Most turnaround delays happen after layout is "done" because of packaging mismatches between EDA exports and fab/PCBA portal expectations.

## Gerber & Excellon Drill Package
- Export **all** copper layers, both solder masks, both paste stencils (omit paste if not assembling), both silkscreens, and a single unambiguous **closed-loop board outline** layer (`Edge.Cuts` / mechanical outline).
- Double-check **Excellon drill units & format** (mm vs inch, zero suppression) and include separate PTH and NPTH files if your fab asks for them.
- **Re-open the exported ZIP in an independent Gerber viewer** (never trust only your CAD canvas). Visually inspect internal planes, cutout slots, drill alignment against pads, and text legibility.

## BOM (Bill of Materials) Preflight
- Include exact **Manufacturer Part Number (MPN)**, Designator list, Quantity, Footprint/Package, and **DNP / Do Not Populate** status. Never rely only on generic descriptions like "10k resistor" or "3.3V LDO".
- Confirm part lifecycle (active vs EOL/NRND), pinout variant (e.g., SOT-23 pin numbering differences between vendors), and operating temperature grade.
- Cross-check stock across at least one alternate distributor/MPN for critical single-source connectors, PMICs, and MCUs.

## Pick-and-Place (Centroid / CPL) Alignment
- Export centroid coordinates in the units and origin requested by the assembler (mm, consistent bottom-side mirroring convention).
- Always inspect the assembler's **3D / placement preview render** before paying — KiCad vs vendor rotation offsets (90°/180°/270°) are the #1 cause of backwards diodes, QFNs, and polarized capacitors.
- Add a clean revision string, date, and layer-order markers (`L1`, `L2`, `L3`, `L4`) inside copper or silkscreen so rev-A and rev-B boards can never be mixed up on the bench.
