# MongoDB Write Concern, Read Preference & Failover Guarantees Pack

An original Apache-2.0 Knowledge Image for database and backend engineers operating MongoDB replica sets: `w: majority` + `j: true` durability against primary rollback, readConcern (`majority`, `linearizable`, `snapshot`) pairing, safe readPreference and retryable writes, and replica set election hygiene.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `151f33ff313c20dfc86b38b689ee6c34f4125081f4999b275982e5e1c16520b1` |
| State root | `sha256-b936d8a4a066d13e5b4f6ec0e719b0ca621120adb2fe2e71b98f9beace5c3b85` |
| Bytes | 12048 |
| Chunks | 8 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `write-concern-and-rollback-safety` | w: majority, j: true, wtimeout, and preventing post-failover write rollbacks |
| `read-concern-and-causal-consistency` | Pairing w: majority with readConcern majority, linearizable, and causal sessions |
| `read-preference-and-retryable-writes` | Secondary read lag traps, retryable writes, and multi-document transaction limits |
| `replica-set-topology-and-elections` | Odd voting member counts, avoiding PSA arbiter pitfalls, and oplog window sizing |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/mongodb-write-concern-pack/build.mjs
node examples/mongodb-write-concern-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/mongodb-write-concern-pack/verification/search.receipt.json \
  --pack examples/mongodb-write-concern-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_d688b33faaf548c588a65ae5",
  "byteSha256": "151f33ff313c20dfc86b38b689ee6c34f4125081f4999b275982e5e1c16520b1",
  "stateRoot": "sha256-b936d8a4a066d13e5b4f6ec0e719b0ca621120adb2fe2e71b98f9beace5c3b85",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/mongodb-write-concern-pack/verification/search.receipt.json \
  --pack examples/mongodb-write-concern-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-9f2ab23720f077502551605bbf9788102ef3371398babe84fbfdaa7f71aa6baf",
  "pack": {
    "byteSha256": "151f33ff313c20dfc86b38b689ee6c34f4125081f4999b275982e5e1c16520b1",
    "stateRoot": "sha256-b936d8a4a066d13e5b4f6ec0e719b0ca621120adb2fe2e71b98f9beace5c3b85"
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
