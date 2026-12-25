# Power Distribution, Decoupling, and Buck/LDO Layout

Power integrity defects rarely show up in functional schematic checks; they appear as EMI failures, random brownouts, ADC noise, or regulator oscillation during bring-up.

## Decoupling Capacitor Placement
- Place each local high-frequency decoupling capacitor (e.g., 100 nF X7R/X5R) **directly next to its VCC/VDD pin**, routing the trace **power rail → cap pad → IC pin** rather than branching off a stub.
- Keep the ground-return via right next to the capacitor GND pad — a single shared, distant ground via can add enough loop inductance to negate the capacitor at tens of MHz.
- Account for **DC bias derating** on Class-II ceramics (X5R/X7R): a 10 µF 0603 10 V cap operating at 5 V can lose 40–70% of its effective capacitance. Choose voltage rating ≥ 2× operating voltage or step up a package size.

## Switching Regulator (Buck / Boost) Hot Loops
- Identify the **high di/dt switching loop** (for a buck: input cap → high-side FET → low-side FET/diode → input cap GND). Minimize its enclosed area on the top layer first.
- Keep the **switch node (SW)** polygon short and compact — wide enough for current, never bloated into an antenna.
- Route the **feedback (FB)** divider away from the SW node and inductor magnetic field; tap the FB trace from the output capacitor pad after filtering, not from the inductor terminal.
- Keep a **solid, unbroken ground reference plane** directly under the regulator on Layer 2 (4-layer board).

## Linear Regulators (LDOs)
- Verify minimum **and** maximum allowed ESR for output stability. Older bipolar LDOs can oscillate with ultra-low-ESR ceramic capacitors unless a small series resistor or tantalum cap is used.
- Check thermal dissipation explicitly: `P_d = (V_in - V_out) × I_load`. Multiply by datasheet `R_theta_JA` using your *actual* copper area, not an idealized lab test board.

## Grounding Pitfall: Avoid Gratuitous Split Planes
- On mixed-signal boards, a single solid ground plane with disciplined **component partitioning** (analog quiet zone, digital switching zone, high-current return zone) almost always outperforms a split ground bridged with ferrite beads or narrow necked traces. Never route high-speed traces across a ground split.
