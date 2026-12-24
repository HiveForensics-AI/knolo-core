# DFM Fabrication, Solder Mask, and Assembly Rules

Catching DFM violations before submitting Gerbers avoids fab engineering hold emails, extra cost, and hidden assembly tombstoning.

## Trace, Ring, and Drill Basics (Standard Low-Cost FR-4)
- **Trace / Space:** Stay at ≥ 0.15 mm (6 mil) for low-cost pools when density permits (0.127 mm / 5 mil typical floor on 4-layer).
- **Annular Ring:** Keep ≥ 0.125–0.15 mm finished annular ring (`(pad_dia - drill_dia) / 2`) to tolerate drill wander without breakout.
- **Hole-to-Copper Clearance:** Keep unrelated copper ≥ 0.25–0.3 mm away from non-plated and plated drill edges.
- **Via-to-Pad Spacing:** Avoid placing open vias directly touching SMD pads (solder thief); maintain a solder-mask web between them or specify via-in-pad filled & capped.

## Solder Mask & Silkscreen Checks
- **Solder-Mask Sliver:** Minimum dam between adjacent SMD pads is typically 0.08–0.10 mm (3–4 mil) depending on mask color (matte black and white often need slightly wider dams than green).
- **Silkscreen:** Never leave silkscreen ink on exposed copper pads — fabs will clip it automatically or reject the job. Keep stroke width ≥ 0.15 mm and text height ≥ 0.8–1.0 mm for legibility.
- **Pin-1 Markers:** Put unambiguous Pin-1 dots/chamfers **outside** the component body footprint so they remain visible after the IC is soldered down.

## Assembly & Panelization Preflight
- **Thermal Reliefs:** Use thermal relief spokes on THT pads connected to large copper planes so hand soldering and wave soldering can melt joints without overheating adjacent pins.
- **Fiducials:** Add at least 3 global fiducial marks (typically 1.0 mm bare copper circle with 2.0–3.0 mm mask opening, asymmetric placement) on every PCBA panel or fine-pitch board, plus local fiducials for QFN/BGA packages ≤ 0.5 mm pitch.
- **Tombstoning Prevention:** Match copper thermal mass on both pads of 0402/0201 passives; avoid attaching one pad directly to a wide solid plane while the other connects to a thin trace.
- **Test Points:** Expose accessible 1.0 mm test pads for every power rail, GND, reset, SWD/JTAG, and primary UART/I2C bus before locking layout.
