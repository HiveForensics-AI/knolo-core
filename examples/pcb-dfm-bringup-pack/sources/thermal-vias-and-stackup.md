# Thermal Vias, Copper Planes, and 2-Layer vs 4-Layer Stackups

## Thermal Via Design Under Exposed Pads (QFN / DFN / Power MOSFETs)
- Place an array of small thermal vias (typically 0.25–0.3 mm finished drill, 0.9–1.2 mm pitch) inside the exposed thermal pad (`EP`) connecting directly to internal and bottom ground/thermal copper planes.
- **Prevent solder wicking during reflow:** Unfilled open vias inside paste-covered pads pull solder down into the hole, starving the joint and tilting small QFNs. Choose one mitigation:
  1. **IPC-4761 Type VII (filled & capped / VIPPO)** — best thermal performance and flatness, higher fab cost.
  2. **Bottom-side tented vias** with slightly reduced stencil aperture (e.g., 60–75% window-pane paste pattern) — low-cost compromise for prototypes.
  3. Move vias slightly outside the paste window when thermal demand permits.

## 2-Layer vs 4-Layer Stackup Selection
- Choose **4 layers** (`Signal / GND / PWR-or-GND / Signal`) whenever a design includes fast edges (USB, SPI ≥ 20 MHz, Ethernet, RF antennas), switching regulators, dense BGAs/QFNs, or EMI compliance targets.
- If using a **2-layer board**, dedicate the bottom layer as a nearly continuous ground plane with only short jumper crossings — stitch around every unavoidable slot with ground vias to keep return loops tight.
- Keep copper coverage reasonably balanced between top and bottom (and inner symmetric pairs) to limit bow and twist during reflow.

## Via & Trace Current Awareness
- Standard 1 oz (35 µm) outer-layer copper handles noticeably more current than 0.5 oz inner-layer copper for the same temperature rise. Always size power traces and via counts for **acceptable temperature rise AND voltage drop**, not just survival.
- When transitioning high-current rails between layers, place multiple parallel vias sized for the current plus margin for thermal cycling.
