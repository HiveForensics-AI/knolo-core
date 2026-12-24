# First Power-Up and Hardware Bring-Up Smoke-Test Checklist

Never plug an untested prototype straight into a high-current USB port or battery pack. A disciplined 10-minute bring-up sequence isolates shorts before components burn.

## Stage 1 — Unpowered Visual & Continuity Inspection
1. Inspect under magnification: IC orientation (Pin-1 vs silkscreen), polarized capacitors (tantalum/electrolytic polarity bar!), diodes/LEDs, fine-pitch solder bridges, missing parts, and tombstoned passives.
2. Measure resistance from **each power rail to GND** in diode/ohm mode. Record values in a bring-up log:
   - Near 0–2 Ω indicates a dead short — stop immediately and locate before applying power.
   - Expect rising resistance on rails with large bulk capacitors as the meter charges them.
3. Check adjacent power rails (e.g., 5 V to 3.3 V, 3.3 V to 1.8 V) for accidental rail-to-rail shorts.

## Stage 2 — Current-Limited First Power-Up
1. Configure a bench supply to nominal input voltage with a **tight current limit** (typically 50–150 mA for low-power MCU boards, calculated slightly above expected idle draw).
2. Watch current draw the instant output is enabled. If it slams into CC (constant current) limit, cut power immediately and probe thermally (IR camera or IPA evaporation — never guess by pressing fingers on hot silicon).
3. Verify each regulator output voltage **within datasheet tolerance** (check both DC value with DMM and ripple/oscillation with an oscilloscope AC-coupled probe).

## Stage 3 — Clocks, Reset, and Debug Interface
1. Verify reset pin de-asserts cleanly to the expected logic high without ringing or slow brownout droop.
2. Probe crystal/oscillator frequency only with a low-capacitance probe (10× or active) so probe loading does not stall startup.
3. Attach SWD/JTAG/ISP programmer, verify target voltage detection and chip ID readout, and run a minimal blink/heartbeat firmware before enabling radios, motors, or external loads.
4. Load subsystems **one at a time** (flash → sensors → radio/comms → actuators/high-power stages), logging idle and peak currents at every step.
