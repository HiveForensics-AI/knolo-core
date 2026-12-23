# in-toto Statement v1 & DSSE Envelope Verification Pack

An original Apache-2.0 Knowledge Image for supply-chain security engineers generating and verifying in-toto v1 attestations and DSSE envelopes: Statement v1 structure and subject digest binding, DSSE Pre-Authentication Encoding (PAE) and signature verification, SLSA Provenance v1 checks, and predicate/signer policy enforcement.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `03670540131cd7a4b70af313c52130371581f9c8241e51c943b5c9d13d91ec4e` |
| State root | `sha256-4bddd0d271cb3084cfd3da479bc9a3bfb03a98879c3c4000e67693e626e72282` |
| Bytes | 11715 |
| Chunks | 8 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `in-toto-statement-v1-structure` | in-toto Statement v1 schema, subject digest binding, and predicateType validation |
| `dsse-envelope-and-pae` | DSSE envelope format, Pre-Authentication Encoding (PAE), and multi-signature checks |
| `slsa-provenance-v1-checks` | Validating SLSA Provenance v1 buildDefinition, builder.id, and resolvedDependencies |
| `policy-enforcement-and-revocation` | Fail-closed admission verification, transparency logs, and expiry handling |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/in-toto-attestation-pack/build.mjs
node examples/in-toto-attestation-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/in-toto-attestation-pack/verification/search.receipt.json \
  --pack examples/in-toto-attestation-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_ffb78741574a4b74af04f73b",
  "byteSha256": "03670540131cd7a4b70af313c52130371581f9c8241e51c943b5c9d13d91ec4e",
  "stateRoot": "sha256-4bddd0d271cb3084cfd3da479bc9a3bfb03a98879c3c4000e67693e626e72282",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/in-toto-attestation-pack/verification/search.receipt.json \
  --pack examples/in-toto-attestation-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-a972557ccfdb442e8e6243680ad0a34045e8e34b88bac0d6a90a5c634234cb5c",
  "pack": {
    "byteSha256": "03670540131cd7a4b70af313c52130371581f9c8241e51c943b5c9d13d91ec4e",
    "stateRoot": "sha256-4bddd0d271cb3084cfd3da479bc9a3bfb03a98879c3c4000e67693e626e72282"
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
