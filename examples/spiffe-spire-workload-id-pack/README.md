# SPIFFE/SPIRE SVID Issuance, Trust Bundles & Rotation Pack

An original Apache-2.0 Knowledge Image for zero-trust infrastructure engineers operating SPIFFE/SPIRE: SPIFFE ID URI grammar and X.509/JWT SVID validation, node/workload attestation selectors, trust bundle federation and rotation without downtime, and Workload API Unix socket hygiene.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field      | Value                                                                     |
| ---------- | ------------------------------------------------------------------------- |
| Scope      | `skills`                                                                  |
| SHA-256    | `2b87a70fbc84038b8e5d4792d1314ad253c999747382906b65633ea46d5231c1`        |
| State root | `sha256-6a9568196a0b0f9df371e1b54cec252b5047d9e2df0a17258e2a1ea8d1eae4f0` |
| Bytes      | 15703                                                                     |
| Chunks     | 12                                                                        |
| License    | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill                                  | Coverage                                                                              |
| -------------------------------------- | ------------------------------------------------------------------------------------- |
| `spiffe-id-and-svid-validation`        | SPIFFE ID URI normalization, X.509 SAN validation, and JWT-SVID audience pinning      |
| `node-and-workload-attestation`        | Hardening SPIRE node attestation, Kubernetes/Unix selectors, and registration entries |
| `trust-bundle-federation-and-rotation` | Safe CA rotation, SPIFFE bundle endpoints, and zero-downtime SVID refresh             |
| `spire-server-and-socket-ops`          | SPIRE Server datastore security, upstream authority, and outage triage                |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/spiffe-spire-workload-id-pack/build.mjs
node --test examples/spiffe-spire-workload-id-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Mount with `@knolo/mcp@0.2.6`

Pinned package versions verified on `staging`:

- `@knolo/mcp@0.2.6`
- `@knolo/cli@6.2.13`
- `@knolo/box@0.1.4`
- `@knolo/core@6.2.7`

```bash
npx -y @knolo/mcp@0.2.6 --config knolo-mcp.json
```

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/spiffe-spire-workload-id-pack/verification/search.receipt.json \
  --pack examples/spiffe-spire-workload-id-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_af004f0af98d46d4a97b4534",
  "byteSha256": "2b87a70fbc84038b8e5d4792d1314ad253c999747382906b65633ea46d5231c1",
  "stateRoot": "sha256-6a9568196a0b0f9df371e1b54cec252b5047d9e2df0a17258e2a1ea8d1eae4f0",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/spiffe-spire-workload-id-pack/verification/search.receipt.json \
  --pack examples/spiffe-spire-workload-id-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-f90d3d4b2adb8b8b45da49578f7fdcce255d79643c460a3d3ee06a73ced8023f",
  "pack": {
    "byteSha256": "2b87a70fbc84038b8e5d4792d1314ad253c999747382906b65633ea46d5231c1",
    "stateRoot": "sha256-6a9568196a0b0f9df371e1b54cec252b5047d9e2df0a17258e2a1ea8d1eae4f0"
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
