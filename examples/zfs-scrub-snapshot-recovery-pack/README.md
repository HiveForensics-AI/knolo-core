# OpenZFS Scrub, Checksum Errors & Snapshot Send/Recv Recovery Pack

An original Apache-2.0 Knowledge Image for storage and infrastructure engineers operating OpenZFS pools: pool health and `CKSUM`/`READ`/`WRITE` fault triage, periodic scrubs and `ashift`/RAIDZ hygiene, incremental `zfs send`/`recv` with resumable tokens and bookmarks, and emergency pool recovery without destructive commands.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `e80db56ddf9f2ecbdff03e0ae864b216a3a958aeecb8f13c6cb16dd7bc018ce5` |
| State root | `sha256-51d7e9ea1ce59669528b8c206113164ca2683b35c36aaed7b881c695055545da` |
| Bytes | 12506 |
| Chunks | 8 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `zpool-status-and-error-triage` | Interpreting READ/WRITE/CKSUM counters, vdev states, and cabling vs media faults |
| `scrub-cadence-and-vdev-hygiene` | Monthly scrub discipline, ashift alignment, capacity ceilings, and safe disk replacement |
| `zfs-send-recv-and-bookmarks` | Incremental replication, -s resumable receive tokens, raw encrypted sends, and bookmarks |
| `pool-import-and-recovery-boundaries` | Read-only recovery imports, avoiding destructive flags, and SLOG/L2ARC myths |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/zfs-scrub-snapshot-recovery-pack/build.mjs
node examples/zfs-scrub-snapshot-recovery-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/zfs-scrub-snapshot-recovery-pack/verification/search.receipt.json \
  --pack examples/zfs-scrub-snapshot-recovery-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_bf124ff80a3d4263aa9070fe",
  "byteSha256": "e80db56ddf9f2ecbdff03e0ae864b216a3a958aeecb8f13c6cb16dd7bc018ce5",
  "stateRoot": "sha256-51d7e9ea1ce59669528b8c206113164ca2683b35c36aaed7b881c695055545da",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/zfs-scrub-snapshot-recovery-pack/verification/search.receipt.json \
  --pack examples/zfs-scrub-snapshot-recovery-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-ec2b802b861d71572dbe2cd1ca9add19ee105d4f9232bceaeafde8708119e0ae",
  "pack": {
    "byteSha256": "e80db56ddf9f2ecbdff03e0ae864b216a3a958aeecb8f13c6cb16dd7bc018ce5",
    "stateRoot": "sha256-51d7e9ea1ce59669528b8c206113164ca2683b35c36aaed7b881c695055545da"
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
