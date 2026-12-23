# CoreDNS & Kubernetes ndots:5, Conntrack UDP Races & Cache Tuning Pack

An original Apache-2.0 Knowledge Image for Kubernetes SREs debugging mysterious 5-second DNS timeouts and CoreDNS saturation: the `ndots:5` 4x–8x query amplification trap, Linux netfilter UDP conntrack SNAT races (`single-request-reopen` / NodeLocal DNSCache), CoreDNS `loop` CrashLoopBackOff diagnosis, and Corefile cache/autopath/upstream tuning.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `53b3d8dd673d995d8b32d58934bdf9ee59509ee2be30d126b207336bbb51e255` |
| State root | `sha256-30d5bd131a70572614a380c9e94c9dc00f0ffbee7309bccfd192d602b0517ae7` |
| Bytes | 12131 |
| Chunks | 8 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `ndots-5-query-amplification` | Eliminating 4x-8x DNS lookup amplification from Kubernetes default ndots:5 |
| `conntrack-udp-5s-timeout-race` | Diagnosing Linux conntrack parallel A+AAAA UDP SNAT drops causing 5-second stalls |
| `coredns-loop-crashloop-and-upstreams` | Fixing CoreDNS loop plugin CrashLoopBackOff and forward upstream health checks |
| `coredns-cache-and-autoscaling` | Tuning Corefile cache TTLs, negative caching, ready probes, and HPA scaling |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/coredns-loop-ndots-pack/build.mjs
node examples/coredns-loop-ndots-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/coredns-loop-ndots-pack/verification/search.receipt.json \
  --pack examples/coredns-loop-ndots-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_48fab06dbe164b0f96bd1126",
  "byteSha256": "53b3d8dd673d995d8b32d58934bdf9ee59509ee2be30d126b207336bbb51e255",
  "stateRoot": "sha256-30d5bd131a70572614a380c9e94c9dc00f0ffbee7309bccfd192d602b0517ae7",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/coredns-loop-ndots-pack/verification/search.receipt.json \
  --pack examples/coredns-loop-ndots-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-a373f3512308b6a60091b37d678d09934c7e91375690872cdde89240faa86d2d",
  "pack": {
    "byteSha256": "53b3d8dd673d995d8b32d58934bdf9ee59509ee2be30d126b207336bbb51e255",
    "stateRoot": "sha256-30d5bd131a70572614a380c9e94c9dc00f0ffbee7309bccfd192d602b0517ae7"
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
