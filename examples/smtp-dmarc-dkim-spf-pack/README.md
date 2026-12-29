# Email Authentication Alignment: SPF, DKIM & DMARC Diagnostics Pack

An original Apache-2.0 Knowledge Image for infrastructure and security engineers hardening outbound email and preventing domain spoofing: SPF 10-lookup limits and `~all` vs `-all`, DKIM 2048-bit key rotation and canonicalization, DMARC strict vs relaxed identifier alignment and `p=reject` rollout, and mailing-list forwarding/ARC caveats.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `9358afe86017a775401f75d7bdad2524ab20c41a2f4bea540dc1b10ed897c45a` |
| State root | `sha256-df1e61442f8be0fec5690df6b1a83e76dc6a0a1fa0da9109b1b3edc9b0e8b1e2` |
| Bytes | 13303 |
| Chunks | 9 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `spf-lookup-limits-and-mechanisms` | SPF RFC 7208 10-DNS-lookup PermError ceiling, void lookup limits, and -all vs ~all |
| `dkim-keys-canonicalization-and-rotation` | DKIM 2048-bit RSA / Ed25519 keys, relaxed/relaxed canonicalization, and zero-downtime selector rotation |
| `dmarc-alignment-and-rollout` | DMARC identifier alignment (aspf/adkim), staged p=none->quarantine->reject, and RUA reports |
| `forwarding-mailing-lists-and-arc` | Why forwarding breaks SPF, mailing-list DKIM breakage, and ARC + MTA-STS |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/smtp-dmarc-dkim-spf-pack/build.mjs
node examples/smtp-dmarc-dkim-spf-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/smtp-dmarc-dkim-spf-pack/verification/search.receipt.json \
  --pack examples/smtp-dmarc-dkim-spf-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_3eea416f4d824befa46f3de1",
  "byteSha256": "9358afe86017a775401f75d7bdad2524ab20c41a2f4bea540dc1b10ed897c45a",
  "stateRoot": "sha256-df1e61442f8be0fec5690df6b1a83e76dc6a0a1fa0da9109b1b3edc9b0e8b1e2",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/smtp-dmarc-dkim-spf-pack/verification/search.receipt.json \
  --pack examples/smtp-dmarc-dkim-spf-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-61e8d45476a89d0ab325b5fef12b3dbe92a15a9e001e029be05a12590b66d7d3",
  "pack": {
    "byteSha256": "9358afe86017a775401f75d7bdad2524ab20c41a2f4bea540dc1b10ed897c45a",
    "stateRoot": "sha256-df1e61442f8be0fec5690df6b1a83e76dc6a0a1fa0da9109b1b3edc9b0e8b1e2"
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
