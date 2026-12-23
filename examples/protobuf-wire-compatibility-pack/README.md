# Protocol Buffers Wire Format & Schema Evolution Safety Pack

An original Apache-2.0 Knowledge Image for backend and API engineers evolving `.proto` schemas without breaking live clients: wire-type compatibility rules, tag reservation and field deletion, proto3 presence/default/enum-zero pitfalls, and `oneof`/packed-repeated/map wire invariants.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `829ec999153216067211c326918b4d78291814596ae9fc1d7fd60cf81423dd51` |
| State root | `sha256-dd73b1d2d85c6d6eff38fd461b77fda7a73a026e3e4cf090aa9e571d5923ecd1` |
| Bytes | 12031 |
| Chunks | 8 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `wire-types-and-compatible-changes` | Varint/I64/LEN/I32 wire types and safe vs breaking scalar changes |
| `field-tags-and-reserved-rules` | Never reusing deleted field numbers, reserved ranges, and ProtoJSON name stability |
| `proto3-presence-and-enum-zero` | Explicit optional presence, zero defaults, unknown enum handling, and UNSPECIFIED |
| `oneof-repeated-and-map-invariants` | Moving fields into oneof, packed repeated scalars, map wire equivalence, and nesting caps |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/protobuf-wire-compatibility-pack/build.mjs
node examples/protobuf-wire-compatibility-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/protobuf-wire-compatibility-pack/verification/search.receipt.json \
  --pack examples/protobuf-wire-compatibility-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_d867feff910d4fbca89b1159",
  "byteSha256": "829ec999153216067211c326918b4d78291814596ae9fc1d7fd60cf81423dd51",
  "stateRoot": "sha256-dd73b1d2d85c6d6eff38fd461b77fda7a73a026e3e4cf090aa9e571d5923ecd1",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/protobuf-wire-compatibility-pack/verification/search.receipt.json \
  --pack examples/protobuf-wire-compatibility-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-d6cfae3ec703d127a95139c893493ae7feb4d13eeda473911935633864831e24",
  "pack": {
    "byteSha256": "829ec999153216067211c326918b4d78291814596ae9fc1d7fd60cf81423dd51",
    "stateRoot": "sha256-dd73b1d2d85c6d6eff38fd461b77fda7a73a026e3e4cf090aa9e571d5923ecd1"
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
