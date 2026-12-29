# Redis Cluster Hash Slots, Split-Brain & Failover Safety Pack

An original Apache-2.0 Knowledge Image for backend and SRE engineers operating Redis Cluster / Valkey: 16384 hash-slot routing and `{hash_tag}` hot-key balance, `min-replicas-to-write` split-brain bounds, `cluster-node-timeout` and failover election safety, and AOF/RDB persistence + memory eviction hygiene.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `15767ed4a92b4d309fe5a925b044834fd0167fb5e3d6ca7108080ebc0fb14fb2` |
| State root | `sha256-b90b00ba6404b062ae610886264ffaaa8367b5aa1d8a0f7f0372c560764435cf` |
| Bytes | 12003 |
| Chunks | 8 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `hash-slots-and-crossslot-keys` | 16384 CRC16 hash slots, {hash_tag} co-location, and hot-shard hazards |
| `failover-quorum-and-split-brain` | Preventing write loss during network partitions via min-replicas-to-write and odd masters |
| `memory-eviction-and-fork-oom` | maxmemory policy selection, copy-on-write fork spikes, and big-key latency freezes |
| `persistence-and-cluster-recovery` | AOF everysec vs RDB durability, cluster-require-full-coverage, and slot repair |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/redis-cluster-failover-pack/build.mjs
node examples/redis-cluster-failover-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/redis-cluster-failover-pack/verification/search.receipt.json \
  --pack examples/redis-cluster-failover-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_bb18c905b2a74b17800e2328",
  "byteSha256": "15767ed4a92b4d309fe5a925b044834fd0167fb5e3d6ca7108080ebc0fb14fb2",
  "stateRoot": "sha256-b90b00ba6404b062ae610886264ffaaa8367b5aa1d8a0f7f0372c560764435cf",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/redis-cluster-failover-pack/verification/search.receipt.json \
  --pack examples/redis-cluster-failover-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-e45ff5a9f53a685534aed21b1418f047188d4ee787295428b629c96719079247",
  "pack": {
    "byteSha256": "15767ed4a92b4d309fe5a925b044834fd0167fb5e3d6ca7108080ebc0fb14fb2",
    "stateRoot": "sha256-b90b00ba6404b062ae610886264ffaaa8367b5aa1d8a0f7f0372c560764435cf"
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
