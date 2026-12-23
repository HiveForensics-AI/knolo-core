# OWASP API Security Top 10 (2023) Audit Pack

An original Apache-2.0 Knowledge Image for security reviewers and AI coding agents auditing REST, GraphQL, and RPC APIs against OWASP API Security Top 10 (2023) failure modes: object-level and property-level authorization (API1/API3/API5), token and authentication verification (API2), rate/pagination/cost ceilings (API4/API6), server-side request forgery (API7), and misconfiguration/inventory drift (API8/API9/API10).

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `2545a736a669ed1e7c06e3e823749b38e3b69d364eb6af843d0f98e24dab95a1` |
| State root | `sha256-2a316471be43109d3caf7f491ca6ae0c17f140127504b2f74adfdcfb6051a56e` |
| Bytes | 18961 |
| Chunks | 14 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `bola-bfla-property-auth` | Object, function, and property authorization (API1, API3, API5) |
| `broken-authentication-tokens` | Authentication, JWT validation, and credential flows (API2) |
| `resource-consumption-business-flows` | Unrestricted resource consumption and sensitive business flows (API4, API6) |
| `ssrf-misconfig-inventory` | SSRF, misconfiguration, inventory, and unsafe API consumption (API7-API10) |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/owasp-api-security-top10-pack/build.mjs
node examples/owasp-api-security-top10-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/owasp-api-security-top10-pack/verification/search.receipt.json \
  --pack examples/owasp-api-security-top10-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_4e305d1b8d224b8fb87b0fd7",
  "byteSha256": "2545a736a669ed1e7c06e3e823749b38e3b69d364eb6af843d0f98e24dab95a1",
  "stateRoot": "sha256-2a316471be43109d3caf7f491ca6ae0c17f140127504b2f74adfdcfb6051a56e",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/owasp-api-security-top10-pack/verification/search.receipt.json \
  --pack examples/owasp-api-security-top10-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-3bc8bc5f840f0419d0a9b9143bf5437415cacd7c2088e2515cc9f79ef7b3bdea",
  "pack": {
    "byteSha256": "2545a736a669ed1e7c06e3e823749b38e3b69d364eb6af843d0f98e24dab95a1",
    "stateRoot": "sha256-2a316471be43109d3caf7f491ca6ae0c17f140127504b2f74adfdcfb6051a56e"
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
