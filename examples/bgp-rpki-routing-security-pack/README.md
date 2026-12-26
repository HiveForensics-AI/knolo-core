# BGP RPKI Route Origin Validation & Prefix Filtering Pack

An original Apache-2.0 Knowledge Image for network engineers operating eBGP peering edges: RPKI Route Origin Authorizations (ROA) and maxLength hygiene, ROV Drop-Invalid policy deployment, IRR/AS-SET prefix filtering and ASPA route-leak prevention, and RPKI-RTR cache resilience.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field      | Value                                                                     |
| ---------- | ------------------------------------------------------------------------- |
| Scope      | `skills`                                                                  |
| SHA-256    | `6948d9c5cbd27debd3f13f1f63306039a14edae70e14e1c2426805cb6c3bf6ea`        |
| State root | `sha256-cb67999103840b06d0d28dc8b2fced471fabc767fba1bf26f2120c37d56881ff` |
| Bytes      | 16106                                                                     |
| Chunks     | 12                                                                        |
| License    | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill                                | Coverage                                                              |
| ------------------------------------ | --------------------------------------------------------------------- |
| `rpki-roa-and-maxlength-hygiene`     | ROA creation, maxLength pitfalls, and multi-origin AS announcements   |
| `rov-drop-invalid-policy`            | Deploying RPKI Route Origin Validation (ROV) and drop-invalid policy  |
| `irr-prefix-filters-and-route-leaks` | IRR/AS-SET prefix limits, bogon filtering, and BGP route-leak defense |
| `rpki-rtr-cache-resilience`          | RPKI-RTR cache redundancy, stale timers, and failure modes            |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/bgp-rpki-routing-security-pack/build.mjs
node --test examples/bgp-rpki-routing-security-pack/smoke.mjs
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
  examples/bgp-rpki-routing-security-pack/verification/search.receipt.json \
  --pack examples/bgp-rpki-routing-security-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_a7f10af4dac74be8b8cfd6e2",
  "byteSha256": "6948d9c5cbd27debd3f13f1f63306039a14edae70e14e1c2426805cb6c3bf6ea",
  "stateRoot": "sha256-cb67999103840b06d0d28dc8b2fced471fabc767fba1bf26f2120c37d56881ff",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/bgp-rpki-routing-security-pack/verification/search.receipt.json \
  --pack examples/bgp-rpki-routing-security-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-f1802b126e33cb2e28d4997c9d0240b6dce64d02c7e451d4022ba84d302e499e",
  "pack": {
    "byteSha256": "6948d9c5cbd27debd3f13f1f63306039a14edae70e14e1c2426805cb6c3bf6ea",
    "stateRoot": "sha256-cb67999103840b06d0d28dc8b2fced471fabc767fba1bf26f2120c37d56881ff"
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
