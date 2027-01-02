# SAML 2.0 XML Signature Wrapping & Assertion Validation Pack

An original Apache-2.0 Knowledge Image for identity and security engineers auditing SAML 2.0 Service Providers: XML Signature Wrapping (XSW) defenses, XML canonicalization and comment-injection traps, strict Assertion conditions (`Audience`, `Recipient`, `InResponseTo`, clock skew), and replay/XXE prevention.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field      | Value                                                                     |
| ---------- | ------------------------------------------------------------------------- |
| Scope      | `skills`                                                                  |
| SHA-256    | `ba78311e74114680db3b6fdea5c598630f58fcc6e8d9d251a40405111ffacd41`        |
| State root | `sha256-98cd62c43097b0078e2ca357f7a18bfef7d9955ba77f568e0495b41c9951333d` |
| Bytes      | 14221                                                                     |
| Chunks     | 10                                                                        |
| License    | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill                               | Coverage                                                                                      |
| ----------------------------------- | --------------------------------------------------------------------------------------------- |
| `xml-signature-wrapping-defense`    | Defeating XSW1-XSW8 by reading strictly from the cryptographically verified subtree           |
| `canonicalization-comments-and-xxe` | Disabling DTD/XXE, XML comments splitting NameID, and exclusive C14N                          |
| `assertion-conditions-and-binding`  | Validating Audience, Recipient, Destination, Issuer, NotBefore/NotOnOrAfter, and InResponseTo |
| `replay-cache-and-encryption`       | Assertion ID replay cache, XML encryption pitfalls, and RelayState open redirects             |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/saml-2-0-xml-signature-pack/build.mjs
node --test examples/saml-2-0-xml-signature-pack/smoke.mjs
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
  examples/saml-2-0-xml-signature-pack/verification/search.receipt.json \
  --pack examples/saml-2-0-xml-signature-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_ad87be8da4104caa96f93f7c",
  "byteSha256": "ba78311e74114680db3b6fdea5c598630f58fcc6e8d9d251a40405111ffacd41",
  "stateRoot": "sha256-98cd62c43097b0078e2ca357f7a18bfef7d9955ba77f568e0495b41c9951333d",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/saml-2-0-xml-signature-pack/verification/search.receipt.json \
  --pack examples/saml-2-0-xml-signature-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-c3506519771b823d8fdccf32acb725f7d2ff6dbc2b30eca529f24fb2099d1edf",
  "pack": {
    "byteSha256": "ba78311e74114680db3b6fdea5c598630f58fcc6e8d9d251a40405111ffacd41",
    "stateRoot": "sha256-98cd62c43097b0078e2ca357f7a18bfef7d9955ba77f568e0495b41c9951333d"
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
