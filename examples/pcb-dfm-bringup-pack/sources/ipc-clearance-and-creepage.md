# Trace Clearance, Creepage, and Board-Edge Keepouts

Clearance is the shortest distance **through air** between two conductors. Creepage is the shortest distance **along the surface** of the insulating laminate or housing between two conductors. Never assume a single DRC rule covers both.

## Practical Baseline Rules (Confirm Against Your Fab & Standard)
- **Low-voltage digital (≤ 12 V DC, internal/external, standard FR-4):** Typical hobby/proto fabs accept 0.127 mm (5 mil) trace/space; use ≥ 0.2 mm (8 mil) where space permits for higher yield and lower cost.
- **5 V – 48 V power rails (uncoated, Pollution Degree 2):** Increase clearance beyond the minimum etch width to tolerate dust, flux residue, and rework bridges. Confirm exact values against IPC-2221B Table 6-1 for your elevation, coating state, and voltage peak (working voltage ≠ surge voltage).
- **Mains / reinforced isolation (≥ 100–240 V AC):** Never rely on generic low-voltage DRC settings. Apply the applicable safety standard (e.g., IEC 62368-1 / IEC 60664-1), add routed air-gap slots when needed, and verify **both** board sides plus mounting hardware, enclosures, and screw heads.

## Copper-to-Edge Keepout
- **Routed / milled board outline:** Keep copper ≥ 0.3 mm (12 mil) inside the board edge (≥ 0.5 mm for power planes).
- **V-scored (V-cut) panels:** Keep copper ≥ 0.4–0.5 mm from the score line so depanelization stress does not expose or short internal planes.
- **Tall components & MLCCs:** Keep ceramic capacitors ≥ 2–3 mm away from V-score lines and screw bosses with orientation parallel to the score line to reduce flex cracking.

## Verification Checklist
- Run net-class-specific clearance rules (HV vs LV vs Signal) before Gerber export.
- Check unmasked test pads, mounting-hole plated rings, and standoff diameters for unintended shorts against chassis ground.
- Record the assumed altitude, pollution degree, and conformal-coat state in the schematic notes so reviewers do not evaluate mains designs under coated-board limits.
