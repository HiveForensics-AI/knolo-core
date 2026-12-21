# TLS / mTLS & X.509 Certificate Rotation Pack

An Apache-2.0 Knowledge Image for engineering and SRE agents operating TLS/mTLS services. It covers zero-downtime CA and leaf rotation, strict X.509 SAN/EKU/Basic Constraints validation, TLS 1.3 cipher and ALPN hygiene, expiry alerting and revocation trade-offs, and Node.js CA bundle pitfalls.

No model calls, no external network dependencies, and no private keys or credentials are included.

## Pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `0c5e2722b6a0dd20b6401e94e8980ebf186ec4309ab29aa08bd77472a5a90f0a` |
| State | `sha256-e8a0e0550c40f1142376171bf804752d7654b186ae21628c5843b250be17ae6b` |
| Bytes | 30,135 |
| Chunks | 25 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`; `verification/pins.json` and `verification/export-report.json` record the same pin.

## Contents

| Skill | What it covers |
| --- | --- |
| `mtls-zero-downtime-rotation` | Dual-trust CA rollout, overlap windows, atomic file swaps, hot reload |
| `x509-san-and-eku-validation` | SAN vs CN matching, `serverAuth`/`clientAuth` EKU, `CA:FALSE`, Name Constraints |
| `tls13-cipher-and-alpn-hygiene` | TLS 1.2/1.3 minimums, ECDHE AEAD suites, ALPN, SNI, 0-RTT replay guardrails |
| `certificate-expiry-alerting-and-crl` | 1/3-lifetime renewal, 30d/14d/7d/72h alert tiers, CRL/OCSP vs short-lived certs |
| `node-tls-and-ca-bundle-pitfalls` | `NODE_EXTRA_CA_CERTS` vs `ca` override, SNI `servername`, `setSecureContext` |

## Rebuild and verify end-to-end

From the repository root, after building the workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/tls-mtls-cert-rotation-pack/verify.mjs
```

`verify.mjs` runs the complete offline workflow:

1. Rebuilds and exports `verification/skills.v5` via `build.mjs` (`knolo-box init/build/status/export --license Apache-2.0` + `knolo verify`).
2. Mounts the pinned image in a temporary `@knolo/mcp` config and queries `dual trust bundle` over stdio MCP (`query.mjs`).
3. Exports a redacted receipt bundle (`knolo receipt export --redact`), verifies it against the pinned image (`knolo receipt verify`), confirms a tampered receipt fails closed (non-zero exit), and produces a citation (`knolo receipt cite`).

## Recorded verification

`verification/search.receipt.json` is a redacted query receipt for `dual trust bundle` against this image.

`knolo receipt verify` (`verification/search.verify.json`):

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_ecae083d81ef4961bef9e1e9",
  "byteSha256": "0c5e2722b6a0dd20b6401e94e8980ebf186ec4309ab29aa08bd77472a5a90f0a",
  "stateRoot": "sha256-e8a0e0550c40f1142376171bf804752d7654b186ae21628c5843b250be17ae6b",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

`knolo receipt cite` (`verification/verified-answer.json`):

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-56968456b9942294b77889e32b0637b3efe241260593bcee2982f27f42e96d82",
  "pack": {
    "byteSha256": "0c5e2722b6a0dd20b6401e94e8980ebf186ec4309ab29aa08bd77472a5a90f0a",
    "stateRoot": "sha256-e8a0e0550c40f1142376171bf804752d7654b186ae21628c5843b250be17ae6b"
  }
}
```

A receipt is an integrity check. It does not mean a claim is proven.
