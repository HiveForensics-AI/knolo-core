# TLS 1.3 KeyShare, ALPN, Middlebox & Downgrade Diagnostics Pack

An original Apache-2.0 Knowledge Image for network, SRE, and security engineers diagnosing TLS 1.3 (RFC 8446) handshake failures: KeyShare/HelloRetryRequest group negotiation, ALPN/SNI and certificate chain failures, middlebox compatibility mode and downgrade sentinels, and 0-RTT early-data replay hazards.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `d31bb814682dd9dd89fb41d1db3dc648d5f9265fa73a6b0381a27544ce1a3154` |
| State root | `sha256-eb8be8e339522914d422c0cd5699e8fadcb01fb2dd53a51af2c091609b00e982` |
| Bytes | 14462 |
| Chunks | 10 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `keyshare-and-helloretryrequest` | KeyShare group mismatch, HelloRetryRequest, and cipher/signature negotiation |
| `sni-alpn-and-certificate-chains` | SNI routing, ALPN protocol mismatch, intermediate chains, and mTLS alerts |
| `middlebox-compat-and-downgrades` | legacy_version 0x0303, supported_versions, downgrade sentinels, and middleboxes |
| `zero-rtt-and-session-resumption` | 0-RTT early data replay hazards, PSK ticket rotation, and key-update limits |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/tls-1-3-handshake-failure-pack/build.mjs
node examples/tls-1-3-handshake-failure-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/tls-1-3-handshake-failure-pack/verification/search.receipt.json \
  --pack examples/tls-1-3-handshake-failure-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_a5e34f7665e340ce8b3774f4",
  "byteSha256": "d31bb814682dd9dd89fb41d1db3dc648d5f9265fa73a6b0381a27544ce1a3154",
  "stateRoot": "sha256-eb8be8e339522914d422c0cd5699e8fadcb01fb2dd53a51af2c091609b00e982",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/tls-1-3-handshake-failure-pack/verification/search.receipt.json \
  --pack examples/tls-1-3-handshake-failure-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-f237cb424868867dabd622dbe1561370087bf4b5bed5e40e18bb5e4f69a553a5",
  "pack": {
    "byteSha256": "d31bb814682dd9dd89fb41d1db3dc648d5f9265fa73a6b0381a27544ce1a3154",
    "stateRoot": "sha256-eb8be8e339522914d422c0cd5699e8fadcb01fb2dd53a51af2c091609b00e982"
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
