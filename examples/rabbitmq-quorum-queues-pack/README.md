# RabbitMQ Quorum Queues, Publisher Confirms & Delivery Limits Pack

An original Apache-2.0 Knowledge Image for backend and platform engineers migrating from classic mirrored queues to RabbitMQ Quorum Queues: Raft-backed Quorum Queues vs Classic queues, Publisher Confirms + mandatory returns, consumer prefetch (`basic.qos`) and `x-delivery-limit` poison-message handling, and memory/disk alarm hygiene.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `32851218cd1a336728d495c82d66d6a50be6103a0413cfc94f54d3a44977ad6e` |
| State root | `sha256-753ffc9b6631a7b6bebb777728eb4f9eec50155bbb9d43cde35743d7d1a9fe7d` |
| Bytes | 12207 |
| Chunks | 8 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `quorum-queues-and-raft-replication` | Quorum Queues (x-queue-type: quorum), odd cluster sizing, and retiring classic HA |
| `publisher-confirms-and-unroutable` | Using Publisher Confirms, mandatory flag, and alternate exchanges for zero silent drops |
| `prefetch-qos-and-poison-messages` | Tuning basic.qos prefetch, manual acks, x-delivery-limit, and dead-lettering |
| `alarms-connections-and-channels` | Memory/disk resource alarms, connection/channel pooling, and network partition handling |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/rabbitmq-quorum-queues-pack/build.mjs
node examples/rabbitmq-quorum-queues-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/rabbitmq-quorum-queues-pack/verification/search.receipt.json \
  --pack examples/rabbitmq-quorum-queues-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_ec261d8b3fa2429587274e9f",
  "byteSha256": "32851218cd1a336728d495c82d66d6a50be6103a0413cfc94f54d3a44977ad6e",
  "stateRoot": "sha256-753ffc9b6631a7b6bebb777728eb4f9eec50155bbb9d43cde35743d7d1a9fe7d",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/rabbitmq-quorum-queues-pack/verification/search.receipt.json \
  --pack examples/rabbitmq-quorum-queues-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-0febc41a44ba506d90f67c817ab225b074e389b2141dd5c78147403b215944c7",
  "pack": {
    "byteSha256": "32851218cd1a336728d495c82d66d6a50be6103a0413cfc94f54d3a44977ad6e",
    "stateRoot": "sha256-753ffc9b6631a7b6bebb777728eb4f9eec50155bbb9d43cde35743d7d1a9fe7d"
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
