# WebAssembly Component Model, WIT Interfaces & WASI 0.2 Isolation Pack

An original Apache-2.0 Knowledge Image for engineers building sandboxed multi-language plugins with the WebAssembly Component Model and WASI 0.2 (Preview 2): WIT world/interface/resource design, Canonical ABI shared-nothing memory isolation, capability-based WASI 0.2 sandboxing, and fuel/epoch interruption limits.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `ecf61a60137abf6322775351d404e796a80074f900567edc5465a51715e3ef44` |
| State root | `sha256-b6779589f03d469ebcff8c844df35252153cd52eacc08ef078e611828f9b2bc6` |
| Bytes | 12221 |
| Chunks | 8 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `wit-worlds-interfaces-and-resources` | Designing WIT worlds, versioned packages, records/variants, and opaque resources |
| `canonical-abi-and-shared-nothing` | Shared-nothing linear memory isolation, lifting/lowering copies, and composition |
| `wasi-0-2-capability-sandboxing` | Least-privilege WASI 0.2 preopened directories, outgoing-handler allowlists, and deterministic clocks |
| `fuel-epochs-and-memory-caps` | Bounding untrusted guest CPU via fuel/epoch interruption and capping linear memory/tables |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/wasm-component-wit-pack/build.mjs
node examples/wasm-component-wit-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/wasm-component-wit-pack/verification/search.receipt.json \
  --pack examples/wasm-component-wit-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_c030ab6dd54a4fa0b473efb5",
  "byteSha256": "ecf61a60137abf6322775351d404e796a80074f900567edc5465a51715e3ef44",
  "stateRoot": "sha256-b6779589f03d469ebcff8c844df35252153cd52eacc08ef078e611828f9b2bc6",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/wasm-component-wit-pack/verification/search.receipt.json \
  --pack examples/wasm-component-wit-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-f2f5b9dc97675b72266073be7c4b68805155762c684949b31b1832b8dd2e5dd9",
  "pack": {
    "byteSha256": "ecf61a60137abf6322775351d404e796a80074f900567edc5465a51715e3ef44",
    "stateRoot": "sha256-b6779589f03d469ebcff8c844df35252153cd52eacc08ef078e611828f9b2bc6"
  }
}
```

Tampering with `pack.byteSha256` in a copy of the receipt bundle is rejected (`verification/search.verify-tampered.json`):

```text
knolo: Receipt bundle pack byte digest mismatch.
```

A receipt is an integrity check. It does not mean a claim is proven.

## License

Apache-2.0. See [`LICENSE`](LICENSE). The pack contains original technical reference notes with zero private data or credentials (`verification/export-report.json` reports zero findings).
