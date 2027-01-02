# ESD, TVS, and External I/O Protection Layout

A TVS diode schematic symbol does almost nothing if placed behind the connector on the far side of the board. ESD pulses carry sub-nanosecond rise times where a few millimeters of trace inductance lets hundreds of volts bypass the clamp.

## Placement Rules
- Place ESD/TVS diodes **first in the signal path**, directly at the external connector pins, **before** series resistors, common-mode chokes, and the protected IC.
- Route the protected line **straight through** the TVS pad (flow-through footprint) whenever available — avoid T-stubs that let fast edge transients continue past the clamp.
- Drop short, direct ground vias from the TVS GND pin straight into the chassis/reference ground plane.

## Selecting TVS & Protection Parts
- Check **reverse standoff voltage (`V_RWM`)** ≥ maximum steady-state signal/rail voltage (including charger/USB tolerance, e.g., 5.25–5.5 V on VBUS).
- Check **line capacitance (`C_j`)** for high-speed buses: USB 2.0 HS (480 Mbps) typically requires low-capacitance arrays (often < 1–3 pF); USB 3.x / HDMI require sub-0.5 pF arrays.
- Verify **clamping voltage (`V_C`)** at the relevant IEC 61000-4-2 or surge current against the downstream IC's absolute maximum pin rating.
- Put **PTC resettable fuses or eFuses** on external power rails with voltage ratings ≥ worst-case fault voltage and trip current accounting for ambient temperature derating inside an enclosure.

## I2C, UART, and Debug Headers
- Add explicit pull-ups on open-drain lines (I2C SDA/SCL, active-low resets) placed at a single well-defined location; check total parallel resistance when connecting modular breakouts.
- Avoid exposing unbuffered MCU GPIOs directly to long external cables or bare finger-touch headers — use 22–100 Ω series damping resistors plus low-leakage ESD clamps where feasible.
