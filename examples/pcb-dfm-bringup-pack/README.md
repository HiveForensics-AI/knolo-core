# PCB Layout, Assembly & Bring-Up DFM Knowledge Pack

**License:** Apache-2.0 (see repository root [`LICENSE`](../../LICENSE)).
**Challenge:** Part of [`#294`](https://github.com/HiveForensics-AI/knolo-core/issues/294) — Lane 3 (Reusable open-source Knowledge Packs and verified receipt demos).

A practical, offline-first V5 Knowledge Image for AI coding/hardware agents reviewing KiCad/Altium/Allegro PCB designs, Gerbers, BOMs, stencils, and first power-up bring-up checklists. Zero secrets, zero private memory/transcripts, zero network calls.

## Contents (`sources/`)

1. `ipc-clearance-and-creepage.md` — Clearance vs. creepage, mains isolation reminders, copper-to-edge & V-score keepouts
2. `power-decoupling-and-rails.md` — Decoupling placement, MLCC DC bias derating, buck hot loops, LDO ESR/thermal checks
3. `esd-tvs-and-io-protection.md` — Flow-through TVS placement, `V_RWM`/`C_j`/`V_C`, PTC/eFuse, I2C/UART pull-ups
4. `thermal-vias-and-stackup.md` — Exposed-pad thermal vias, solder-wicking mitigations (VIPPO/tenting), 2- vs 4-layer stackups
5. `dfm-fab-and-stencil-rules.md` — Annular ring, solder-mask slivers, silkscreen-over-pad, fiducials, tombstoning prevention
6. `bringup-smoke-test-checklist.md` — Unpowered rail resistance checks, current-limited first power-up, clocks/SWD sequence
7. `gerber-bom-pnp-release-gate.md` — Excellon drill units, closed-loop outline, MPN/DNP checks, centroid rotation verification
8. `high-speed-diff-pairs-and-emi.md` — Return-plane continuity, stitching vias, diff-pair stackup tuning, RF antenna keepouts

> **Integrity disclaimer:** A Knolo receipt is an integrity check confirming the image bytes, policy root, and replayed query match the pin. It does not mean an engineering claim or safety standard is certified—always verify design limits against your fabricator's capabilities and applicable standards (e.g., IPC-2221B, IEC 62368-1).

## Run & Verify Offline (macOS / Linux / Windows)

```bash
npm ci && npm run build
node examples/pcb-dfm-bringup-pack/run.mjs
node --test examples/pcb-dfm-bringup-pack/smoke.mjs
```

No `--allow-private` flag is used. Every child process runs against an isolated temporary `HOME`/`USERPROFILE`, leaving your real `~/.knolo` and `~/.grok` untouched.

## Verified Pins & Output (Windows, Node v24.20.0)

- **Image size:** `45,227` bytes (exported byte-identical to built `skills.v5`)
- **Pack `sha256`:** `d83c96350a85a1c1437910d72e51a28cbcd4f2ff02d5b0f447855610dd3ff628`
- **Pack `stateRoot`:** `sha256-052be51dc1271bf042ca1d94bab7dbfa9e16b775d4e7f41cf419ec70c6a5b192`
- **Reference:** `community/pcb-dfm-bringup-pack@1.0.0`

### `knolo receipt verify` (`verified/pcb-dfm.receipt.json`, caller redacted)

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_14630e7a01464ca7ac23f19d",
  "byteSha256": "d83c96350a85a1c1437910d72e51a28cbcd4f2ff02d5b0f447855610dd3ff628",
  "stateRoot": "sha256-052be51dc1271bf042ca1d94bab7dbfa9e16b775d4e7f41cf419ec70c6a5b192",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

### `knolo receipt cite` (`verified/pcb-dfm.verified-answer.json`)

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-2fabc95509b16d26d24ce776d05cfecf310caf8215fea6e9739be85d989cf9e8",
  "pack": {
    "byteSha256": "d83c96350a85a1c1437910d72e51a28cbcd4f2ff02d5b0f447855610dd3ff628",
    "stateRoot": "sha256-052be51dc1271bf042ca1d94bab7dbfa9e16b775d4e7f41cf419ec70c6a5b192",
    "reference": "community/pcb-dfm-bringup-pack@1.0.0"
  }
}
```
