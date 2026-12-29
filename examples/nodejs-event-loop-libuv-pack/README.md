# Node.js Event Loop Phases, Microtasks & libuv Threadpool Pack

An original Apache-2.0 Knowledge Image for Node.js systems engineers diagnosing latency spikes, starvation, and concurrency bottlenecks: libuv event-loop phases and `process.nextTick` vs Promise microtask ordering, `UV_THREADPOOL_SIZE` contention (`dns.lookup`, `fs`, `crypto`, `zlib`), event-loop lag monitoring, and backpressure-safe streaming.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `c2333e195dfa13b72552fe7dde247420bca15531d636cd831e7b4e0bc17cb0f1` |
| State root | `sha256-8d5a3f99fa37376ad37e5c88e452759f9cbd81b79a473c176c2e10a2257fe7f8` |
| Bytes | 13741 |
| Chunks | 10 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `event-loop-phases-and-microtasks` | libuv phases, process.nextTick starvation, Promise microtasks, and setImmediate vs setTimeout |
| `libuv-threadpool-and-dns-contention` | UV_THREADPOOL_SIZE=4 bottlenecks across fs, crypto, zlib, and dns.lookup |
| `event-loop-lag-and-cpu-profiling` | Measuring event loop delay with monitorEventLoopDelay and spotting sync blockers |
| `streams-backpressure-and-cleanup` | Respecting stream.write() backpressure, stream.pipeline(), and AbortSignal cleanup |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/nodejs-event-loop-libuv-pack/build.mjs
node examples/nodejs-event-loop-libuv-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/nodejs-event-loop-libuv-pack/verification/search.receipt.json \
  --pack examples/nodejs-event-loop-libuv-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_72ae99e3f11f43a5b6565906",
  "byteSha256": "c2333e195dfa13b72552fe7dde247420bca15531d636cd831e7b4e0bc17cb0f1",
  "stateRoot": "sha256-8d5a3f99fa37376ad37e5c88e452759f9cbd81b79a473c176c2e10a2257fe7f8",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/nodejs-event-loop-libuv-pack/verification/search.receipt.json \
  --pack examples/nodejs-event-loop-libuv-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-b0703b378b82e076395936cc3bc1d24de482eabc1504c5198608c229adce3176",
  "pack": {
    "byteSha256": "c2333e195dfa13b72552fe7dde247420bca15531d636cd831e7b4e0bc17cb0f1",
    "stateRoot": "sha256-8d5a3f99fa37376ad37e5c88e452759f9cbd81b79a473c176c2e10a2257fe7f8"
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
