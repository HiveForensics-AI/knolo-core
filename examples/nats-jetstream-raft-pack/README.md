# NATS JetStream Raft Streams, Ack Policies & Consumer Replay Pack

An original Apache-2.0 Knowledge Image for distributed-systems engineers running NATS JetStream: Raft R3/R5 stream replication and placement tags, AckExplicit/MaxAckPending/AckWait backpressure tuning, WorkQueue vs Limits vs Interest retention rules, and stream/consumer disaster recovery.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `408093a2261ce60763723b173d11b4feb56d4eaf2075f01c02f20e2ce0befeb8` |
| State root | `sha256-a0800377ee6ba166dbf746f981aa883c62084a268327e474c145dd7e5c00142f` |
| Bytes | 12910 |
| Chunks | 9 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `raft-streams-and-quorum-placement` | R3/R5 Raft stream replicas, placement tags, and meta-group leader health |
| `retention-policies-and-dedup` | Limits vs WorkQueue vs Interest retention, Nats-Msg-Id dedup, and DiscardNew |
| `consumer-ack-policies-and-pull` | Pull consumers over push, AckExplicit, MaxAckPending, AckWait, and Nak with delay |
| `jetstream-triage-and-stepdown` | Diagnosing stalled Raft leaders, nats stream report, and safe rolling upgrades |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/nats-jetstream-raft-pack/build.mjs
node examples/nats-jetstream-raft-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/nats-jetstream-raft-pack/verification/search.receipt.json \
  --pack examples/nats-jetstream-raft-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_4f8add4afcd843c4831fe8aa",
  "byteSha256": "408093a2261ce60763723b173d11b4feb56d4eaf2075f01c02f20e2ce0befeb8",
  "stateRoot": "sha256-a0800377ee6ba166dbf746f981aa883c62084a268327e474c145dd7e5c00142f",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/nats-jetstream-raft-pack/verification/search.receipt.json \
  --pack examples/nats-jetstream-raft-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-3acbb6f85bc1711636005b8ba8d4b84148e0b1c033989d9d29bb4fe2a39ca9e3",
  "pack": {
    "byteSha256": "408093a2261ce60763723b173d11b4feb56d4eaf2075f01c02f20e2ce0befeb8",
    "stateRoot": "sha256-a0800377ee6ba166dbf746f981aa883c62084a268327e474c145dd7e5c00142f"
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
