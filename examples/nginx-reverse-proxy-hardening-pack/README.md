# NGINX Reverse Proxy Headers, Timeouts & Smuggling Defense Pack

An original Apache-2.0 Knowledge Image for SRE and security engineers operating NGINX reverse proxies: X-Forwarded-* and Real-IP trust boundaries, HTTP request smuggling and path-normalization defenses, timeout/body/buffer budgets against slowloris and memory spikes, and upstream TLS + header hygiene.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `5c1603d3369ba55ac0a848704da5394c68d9052035bce195fafb378d89237e75` |
| State root | `sha256-51b5b1022dfaaf3d2ec04096a1a326b0980ef2ff32c957713f031f08dcb4ca11` |
| Bytes | 17026 |
| Chunks | 12 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `forwarded-headers-trust-boundary` | X-Forwarded-*, Host, and real_ip trust boundary hygiene |
| `smuggling-and-path-normalization` | HTTP request smuggling, off-by-slash, and URI normalization |
| `timeout-buffer-and-limit-budgets` | Slowloris timeouts, body caps, buffering, and rate limits |
| `tls-upstream-and-header-hygiene` | TLS 1.2/1.3, upstream certificate verification, and response headers |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/nginx-reverse-proxy-hardening-pack/build.mjs
node examples/nginx-reverse-proxy-hardening-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/nginx-reverse-proxy-hardening-pack/verification/search.receipt.json \
  --pack examples/nginx-reverse-proxy-hardening-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_df9ae02b01e04267b3a25309",
  "byteSha256": "5c1603d3369ba55ac0a848704da5394c68d9052035bce195fafb378d89237e75",
  "stateRoot": "sha256-51b5b1022dfaaf3d2ec04096a1a326b0980ef2ff32c957713f031f08dcb4ca11",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/nginx-reverse-proxy-hardening-pack/verification/search.receipt.json \
  --pack examples/nginx-reverse-proxy-hardening-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-3a8fb5faad34fb65bc374c98ba9855009b4fb32c68ec4f40d2853ba87520996d",
  "pack": {
    "byteSha256": "5c1603d3369ba55ac0a848704da5394c68d9052035bce195fafb378d89237e75",
    "stateRoot": "sha256-51b5b1022dfaaf3d2ec04096a1a326b0980ef2ff32c957713f031f08dcb4ca11"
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
