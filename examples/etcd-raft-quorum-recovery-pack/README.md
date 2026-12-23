# etcd Raft Quorum, Compaction, Defrag & Snapshot Disaster Recovery Pack

An original Apache-2.0 Knowledge Image for Kubernetes and distributed-systems SREs operating etcd clusters: odd-node Raft quorum sizing and `fdatasync` NVMe latency budgets, MVCC compaction vs online `defrag` and `NOSPACE` alarm recovery, learner promotions, and clean snapshot restore without split-brain.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `b90039fd8c451253cdbf3986b10822a12e17410429155e894729d23b51876a89` |
| State root | `sha256-cb2b4a7decb47b2b848d57fa527b0419f38ac4dc4ec2ed83b4602cec6f774532` |
| Bytes | 12084 |
| Chunks | 8 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `raft-quorum-and-disk-latency` | Odd-node Raft quorums (3/5), WAL fdatasync p99 latency, and heartbeat/election timers |
| `compaction-defrag-and-nospace-alarm` | MVCC history compaction, rolling member defrag, and clearing NOSPACE alarms |
| `safe-member-replacement-and-learners` | Replacing failed etcd members safely using learner nodes before voting promotion |
| `snapshot-backup-and-disaster-recovery` | Verified etcdctl snapshot save, clean multi-node restore, and preventing split-brain |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/etcd-raft-quorum-recovery-pack/build.mjs
node examples/etcd-raft-quorum-recovery-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/etcd-raft-quorum-recovery-pack/verification/search.receipt.json \
  --pack examples/etcd-raft-quorum-recovery-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_cac1ac32d43c4c45b3759743",
  "byteSha256": "b90039fd8c451253cdbf3986b10822a12e17410429155e894729d23b51876a89",
  "stateRoot": "sha256-cb2b4a7decb47b2b848d57fa527b0419f38ac4dc4ec2ed83b4602cec6f774532",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/etcd-raft-quorum-recovery-pack/verification/search.receipt.json \
  --pack examples/etcd-raft-quorum-recovery-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-a8c25a9a8fe9af4162c66c2fc9c9dac7ec8eebd42df994585d078828feae6bed",
  "pack": {
    "byteSha256": "b90039fd8c451253cdbf3986b10822a12e17410429155e894729d23b51876a89",
    "stateRoot": "sha256-cb2b4a7decb47b2b848d57fa527b0419f38ac4dc4ec2ed83b4602cec6f774532"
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
