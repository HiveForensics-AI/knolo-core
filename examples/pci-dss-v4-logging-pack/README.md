# PCI DSS v4.0 Requirement 10 Audit Logging & Tamper Evidence Pack

An original Apache-2.0 Knowledge Image for engineering and security teams implementing PCI DSS v4.0 Requirement 10 logging controls (orientation checklist, not a QSA compliance opinion): mandatory audit event categories and fields (10.2), tamper-evident write-once log protection (10.3), automated log review & failure alerting (10.4/10.7), and NTP time sync & 12-month retention (10.5/10.6).

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `2928c224b8b6c912fe714156b217d39126d5ad6a209d01dc8beb1aa0fb18f5ce` |
| State root | `sha256-1b16845b528250ea6a8c613aab3450d8a175e2b897675f8bef9b187f0daaca3d` |
| Bytes | 14176 |
| Chunks | 10 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `mandatory-events-and-fields` | PCI DSS v4.0 Req 10.2.1/10.2.2 required audit events and six mandatory fields |
| `log-integrity-and-tamper-evidence` | Centralized append-only log shipping, WORM/Object Lock, and separation of duties (10.3) |
| `automated-review-and-failure-alerting` | Automated daily SIEM review (10.4.1.1) and detecting silent logging failures (10.7) |
| `time-synchronization-and-retention` | Authenticated NTP/PTP clock sync (10.6) and 12-month / 3-month online retention (10.5) |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/pci-dss-v4-logging-pack/build.mjs
node examples/pci-dss-v4-logging-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/pci-dss-v4-logging-pack/verification/search.receipt.json \
  --pack examples/pci-dss-v4-logging-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_17a30d7616d340b48cbf6fa5",
  "byteSha256": "2928c224b8b6c912fe714156b217d39126d5ad6a209d01dc8beb1aa0fb18f5ce",
  "stateRoot": "sha256-1b16845b528250ea6a8c613aab3450d8a175e2b897675f8bef9b187f0daaca3d",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/pci-dss-v4-logging-pack/verification/search.receipt.json \
  --pack examples/pci-dss-v4-logging-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-09046392adedd95cbb77936affdfa5749c74942affa6b31d598c696dc6614742",
  "pack": {
    "byteSha256": "2928c224b8b6c912fe714156b217d39126d5ad6a209d01dc8beb1aa0fb18f5ce",
    "stateRoot": "sha256-1b16845b528250ea6a8c613aab3450d8a175e2b897675f8bef9b187f0daaca3d"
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
