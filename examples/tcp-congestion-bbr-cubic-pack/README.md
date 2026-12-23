# TCP Congestion Control (CUBIC vs BBR) & Socket Buffer Tuning Pack

An original Apache-2.0 Knowledge Image for network and Linux performance engineers tuning TCP throughput and tail latency: CUBIC loss-based vs BBR model-based pacing mechanics, Bandwidth-Delay Product (BDP) socket buffer sizing (`rmem_max`/`wmem_max`), FQ pacing qdisc and `tcp_slow_start_after_idle`, and `ss -ti` diagnostics.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `a95067b61656e3ce7b71b263dbf2f577ab0aa5eaf54c9c2df41d7d1e3ddb7f62` |
| State root | `sha256-82db025174d3c3405d7b2ab7171027c88d43d8161f5507fe00a54a559fbce063` |
| Bytes | 12824 |
| Chunks | 9 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `cubic-vs-bbr-mechanics` | Loss-based CUBIC vs bottleneck-bandwidth BBR and mixed-flow fairness caveats |
| `bdp-and-socket-buffer-sizing` | Computing Bandwidth-Delay Product (BDP) and tuning tcp_rmem, tcp_wmem, and rmem_max |
| `fq-pacing-and-idle-slow-start` | Mandatory tc fq qdisc for BBR pacing, tcp_slow_start_after_idle, and ECN/MTU checks |
| `ss-ti-and-bottleneck-triage` | Reading ss -ti output to distinguish cwnd-limited, rwnd-limited, and app-limited flows |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/tcp-congestion-bbr-cubic-pack/build.mjs
node examples/tcp-congestion-bbr-cubic-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/tcp-congestion-bbr-cubic-pack/verification/search.receipt.json \
  --pack examples/tcp-congestion-bbr-cubic-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_86b96bc9654749f39788d5a4",
  "byteSha256": "a95067b61656e3ce7b71b263dbf2f577ab0aa5eaf54c9c2df41d7d1e3ddb7f62",
  "stateRoot": "sha256-82db025174d3c3405d7b2ab7171027c88d43d8161f5507fe00a54a559fbce063",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/tcp-congestion-bbr-cubic-pack/verification/search.receipt.json \
  --pack examples/tcp-congestion-bbr-cubic-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-850a64530defc7bfccc0914a558b66bb091497621e4112c282bd1871c5b69c01",
  "pack": {
    "byteSha256": "a95067b61656e3ce7b71b263dbf2f577ab0aa5eaf54c9c2df41d7d1e3ddb7f62",
    "stateRoot": "sha256-82db025174d3c3405d7b2ab7171027c88d43d8161f5507fe00a54a559fbce063"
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
