# ESP32 TinyML Field Pack

An Apache-2.0 Knowledge Image for agents building, quantizing, validating, and
deploying compact TinyML models on classic ESP32 microcontrollers. It distills
five recurring embedded ML traps: DRAM vs. startup heap accounting, symmetric
`int16` weight quantization and parity verification, framed UART protocol
hardening, small-group tabular leakage guards, and single-pass `96x96` RGB
feature extraction with a 5-row stack ring buffer.

No model calls, no private data, and no secrets were used.

## Pin

| Field   | Value                                                              |
| ------- | ------------------------------------------------------------------ |
| Scope   | `skills`                                                           |
| SHA-256 | `7a8d92a8c7a7f74b2c1d2acdfc977c5b913b490bf93d835777dab6a09021d528` |
| State   | `sha256-c40082b802daac9ce453b4f41a4ee88699f84491917c962b940c4de230fd2924` |
| Bytes   | 28,212                                                             |
| Chunks  | 22                                                                 |
| License | Apache-2.0                                                         |

The committed image is `verification/skills.v5`; `verification/pins.json` and
`verification/export-report.json` record the same pin. All skill files use LF
line endings.

## Contents

| Skill                           | What it covers                                                                      |
| ------------------------------- | ----------------------------------------------------------------------------------- |
| `esp32-flash-ram-budgets`       | Flash `.rodata` weights, ~160 KB static DRAM limit, `malloc`/`heap_claimed`, `Huge APP` |
| `int16-weight-quantization`     | Symmetric per-tensor `int16` scaling and independent `float32` parity verification  |
| `serial-protocol-hardening`     | 115200 8N1 framing, CRLF handling, NaN/spike clamping, excluding I/O from `latency_us` |
| `tabular-sensor-leakage-guards` | Group-held-out splits, visit weighting, dropping weekly-constant & collinear columns |
| `image-feature-ring-buffer`     | EXIF transpose parity, 5-row stack ring buffer (`0 B` heap), hierarchical softmax   |

## Rebuild

From the repository root, after building `@knolo/core`, `@knolo/box`, and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/esp32-tinyml-field-pack/build.mjs
```

`build.mjs` uses a temporary publisher home (`KNOLO_PACK_PUBLISHER` overrides
it), runs `knolo-box init`, `build`, `status`, `knolo verify`, and
`knolo-box export --license Apache-2.0` into `verification/`.

## Mount, Query, and Verify Receipts

Run the offline end-to-end smoke test (verifies the committed pin, queries over
stdio MCP, exports a redacted receipt, confirms tampered receipts fail closed,
and emits a `knolo-verified-answer-v1` citation):

```bash
node --test examples/esp32-tinyml-field-pack/smoke.mjs
```

Manual commands against `verification/skills.v5` and `verification/policy.json`:

```bash
KNOLO_MCP_CONFIG=/absolute/knolo-mcp.json \
  node examples/esp32-tinyml-field-pack/query.mjs "int16 quantization parity"

knolo receipt export <qr_...> --config /absolute/knolo-mcp.json --redact \
  --out search.receipt.json
knolo receipt verify search.receipt.json --pack examples/esp32-tinyml-field-pack/verification/skills.v5
knolo receipt cite search.receipt.json --pack examples/esp32-tinyml-field-pack/verification/skills.v5 \
  --out verified-answer.json
```

## Recorded Verification

A receipt proves **integrity** (record-and-replay against the pinned image
bytes and `stateRoot`); it does not prove that a factual claim is true.

`knolo receipt verify` (`verification/search.verify.json`):

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_c6b505eeb7e24847a1d3c2ac",
  "byteSha256": "7a8d92a8c7a7f74b2c1d2acdfc977c5b913b490bf93d835777dab6a09021d528",
  "stateRoot": "sha256-c40082b802daac9ce453b4f41a4ee88699f84491917c962b940c4de230fd2924",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

`knolo receipt cite` (`verification/search.cite.json`):

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-2ab2aad38af1ae1d6fa52ea73025fc773cecbcb9a920f9c44edddb2d7cecaf55",
  "pack": {
    "byteSha256": "7a8d92a8c7a7f74b2c1d2acdfc977c5b913b490bf93d835777dab6a09021d528",
    "stateRoot": "sha256-c40082b802daac9ce453b4f41a4ee88699f84491917c962b940c4de230fd2924"
  }
}
```

Tampered query check (`verification/search.verify-tampered.json`): exits `1`
with `knolo: Receipt bundle query text does not match its plan.`

## License

Apache-2.0.
