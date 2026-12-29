# DNSSEC DS/DNSKEY Chain-of-Trust, NSEC3 & Key-Rollover Triage Pack

An original Apache-2.0 Knowledge Image for DNS and infrastructure engineers debugging DNSSEC validation failures: DS -> DNSKEY -> RRSIG chain validation and `SERVFAIL` diagnosis, KSK/ZSK rollover TTL timing, NSEC vs NSEC3 iteration/opt-out hazards, and EDNS0 fragmentation/MTU triage.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `65cbab9fadc4cbc8fdb4fe07be0e31a95d305bb90b34b56272b344b8ba192299` |
| State root | `sha256-2166c3ba4590dc2d54bbf8a478752c5328394a03fd5998dca479b4b68c8e0152` |
| Bytes | 12273 |
| Chunks | 8 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `chain-of-trust-and-servfail-triage` | Tracing DS -> DNSKEY -> RRSIG validation with delv and dig +dnssec +cd |
| `ksk-zsk-key-rollover-timing` | Pre-publish ZSK and double-DS/double-KSK rollover TTL waiting rules |
| `nsec-nsec3-and-nxdomain-proofs` | Authenticated denial of existence, NSEC3 iteration caps, and opt-out boundaries |
| `edns0-mtu-and-tcp-fallback` | EDNS0 1232-byte payload sizing, IP fragmentation drops, and mandatory TCP/53 |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/dnssec-chain-triage-pack/build.mjs
node examples/dnssec-chain-triage-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/dnssec-chain-triage-pack/verification/search.receipt.json \
  --pack examples/dnssec-chain-triage-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_df12182184af4ec1b2caa613",
  "byteSha256": "65cbab9fadc4cbc8fdb4fe07be0e31a95d305bb90b34b56272b344b8ba192299",
  "stateRoot": "sha256-2166c3ba4590dc2d54bbf8a478752c5328394a03fd5998dca479b4b68c8e0152",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/dnssec-chain-triage-pack/verification/search.receipt.json \
  --pack examples/dnssec-chain-triage-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-eb5260ab9565f2951672929166038d9d204c028ee8462a7696b3282c9a667221",
  "pack": {
    "byteSha256": "65cbab9fadc4cbc8fdb4fe07be0e31a95d305bb90b34b56272b344b8ba192299",
    "stateRoot": "sha256-2166c3ba4590dc2d54bbf8a478752c5328394a03fd5998dca479b4b68c8e0152"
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
