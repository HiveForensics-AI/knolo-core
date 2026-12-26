# FIPS 140-3 Approved Algorithms & Module Boundary Checklist Pack

An original Apache-2.0 Knowledge Image for security and compliance engineers preparing systems for FIPS 140-3 environments (orientation checklist, not formal CMVP validation advice): approved vs non-approved algorithms and key sizes, cryptographic module boundaries and static-link traps, DRBG/entropy/zeroization, and self-test fail-closed states.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field      | Value                                                                     |
| ---------- | ------------------------------------------------------------------------- |
| Scope      | `skills`                                                                  |
| SHA-256    | `b9d6103c345c8f2e1f42c05a5dd319d889de7279eb80541db2b0ea7f91c17ec3`        |
| State root | `sha256-4c35487ed99bd5b8ef82a1d2a8d68626460873b2fc7190b40cf652b66df79498` |
| Bytes      | 12733                                                                     |
| Chunks     | 8                                                                         |
| License    | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill                                 | Coverage                                                                                 |
| ------------------------------------- | ---------------------------------------------------------------------------------------- |
| `approved-algorithms-and-key-sizes`   | FIPS 140-3 / SP 800-131A approved ciphers, hashes, MACs, and key-size floors             |
| `module-boundaries-and-linking-traps` | Cryptographic module boundaries, OpenSSL 3 FIPS provider, and pure-language crypto leaks |
| `drbg-entropy-and-key-zeroization`    | SP 800-90A DRBG, SP 800-90B entropy sources, GCM IV uniqueness, and SSP zeroization      |
| `self-tests-and-audit-evidence`       | Power-up self-tests (CAST/KAT), fail-closed error state, and CMVP verification           |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/fips-140-3-crypto-boundaries-pack/build.mjs
node --test examples/fips-140-3-crypto-boundaries-pack/smoke.mjs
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
  examples/fips-140-3-crypto-boundaries-pack/verification/search.receipt.json \
  --pack examples/fips-140-3-crypto-boundaries-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_0c44d9ea05fc4be384329818",
  "byteSha256": "b9d6103c345c8f2e1f42c05a5dd319d889de7279eb80541db2b0ea7f91c17ec3",
  "stateRoot": "sha256-4c35487ed99bd5b8ef82a1d2a8d68626460873b2fc7190b40cf652b66df79498",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/fips-140-3-crypto-boundaries-pack/verification/search.receipt.json \
  --pack examples/fips-140-3-crypto-boundaries-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-5de5e2020c67ed13c0e4e8f9db117df9051c482988a797961c50a46727fb2815",
  "pack": {
    "byteSha256": "b9d6103c345c8f2e1f42c05a5dd319d889de7279eb80541db2b0ea7f91c17ec3",
    "stateRoot": "sha256-4c35487ed99bd5b8ef82a1d2a8d68626460873b2fc7190b40cf652b66df79498"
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
