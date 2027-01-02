# High-Speed Differential Pairs, Return Paths, and Keepouts

## Reference Planes & Return Currents
- At frequencies above a few MHz (and any fast digital edge regardless of clock rate), return current flows **directly beneath the signal trace** on the nearest reference plane, NOT along the shortest DC path.
- Never route high-speed traces (USB, SPI, MIPI, Ethernet, clocks) across splits or dense via voids in their adjacent reference plane.
- Whenever a high-speed signal changes layers via a signal via, place a **ground stitching via immediately adjacent** (within ~1 mm) to give the return current a low-inductance vertical path between reference planes.

## Differential Pairs (USB 2.0, USB 3.x, Ethernet, CAN)
- Compute trace width and intra-pair gap from your **exact fab stackup** (dielectric thickness, `Er`, copper weight, soldermask effect) — never reuse width/gap numbers copied from a different 4-layer stackup.
- Match lengths **at the mismatch location** (near asymmetric connector or IC breakouts), not solely at the end of a long run. Typical USB 2.0 HS tolerance allows a few mm of skew; USB 3.x / HDMI / DDR demand far tighter matching.
- Avoid 90° sharp bends on high-speed lines when avoidable; use 45° miters or smooth arcs.

## Crystal & RF Antenna Keepouts
- Place crystals and load capacitors close to MCU pins, surrounded by a clean quiet zone free of switching SW nodes and fast digital buses beneath them.
- On PCB trace/chip antennas (BLE, Wi-Fi, LoRa), strictly enforce the manufacturer's **all-layer copper keepout zone** (including ground planes and enclosure metal fasteners!) and follow the exact feedline impedance and pi-matching network layout.
- Leave footprint pads for a pi-network matching stage (`shunt-series-shunt`, populated with 0 Ω + DNP initially) whenever tuning in a real enclosure is anticipated.
