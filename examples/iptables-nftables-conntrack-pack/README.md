# Linux nftables / netfilter Conntrack Exhaustion, NAT & Stateful Firewall Pack

An original Apache-2.0 Knowledge Image for Linux systems and network engineers operating stateful firewalls and NAT gateways: `nf_conntrack` table exhaustion (`table full, dropping packet`) and timeout tuning, atomic `nftables` ruleset commits and `ct state invalid` drops, `NOTRACK` raw-table bypass for high-PPS services, and mixed legacy/nft trap avoidance.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `b8c2867293c73a113b53e80d6970c20735bc08458a9ff8e67e2653c07582d27e` |
| State root | `sha256-17b1d25a8d33d34424ce3cce0fa2ad051256133c1617a8fe7d3d2ce7fa4f2cd2` |
| Bytes | 12620 |
| Chunks | 8 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `conntrack-table-exhaustion-triage` | Sizing nf_conntrack_max, hashsize, TIME_WAIT/UDP timeouts, and monitoring drops |
| `atomic-nftables-and-stateful-rules` | Atomic nft -f ruleset commits, inet family dual-stack, and ct state ordering |
| `notrack-bypass-and-ddos-hygiene` | Using raw prerouting/output notrack for high-PPS stateless traffic and SYN flood hygiene |
| `avoiding-legacy-vs-nft-conflicts` | Preventing split-brain between iptables-legacy, iptables-nft, ufw, and Docker/K8s |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/iptables-nftables-conntrack-pack/build.mjs
node examples/iptables-nftables-conntrack-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/iptables-nftables-conntrack-pack/verification/search.receipt.json \
  --pack examples/iptables-nftables-conntrack-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_911247e9b012495db428f613",
  "byteSha256": "b8c2867293c73a113b53e80d6970c20735bc08458a9ff8e67e2653c07582d27e",
  "stateRoot": "sha256-17b1d25a8d33d34424ce3cce0fa2ad051256133c1617a8fe7d3d2ce7fa4f2cd2",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/iptables-nftables-conntrack-pack/verification/search.receipt.json \
  --pack examples/iptables-nftables-conntrack-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-ebad27db6cd20f1956ac81afbe8129d46e44825845b854387dbaaf454d446539",
  "pack": {
    "byteSha256": "b8c2867293c73a113b53e80d6970c20735bc08458a9ff8e67e2653c07582d27e",
    "stateRoot": "sha256-17b1d25a8d33d34424ce3cce0fa2ad051256133c1617a8fe7d3d2ce7fa4f2cd2"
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
