# Go Memory Model Happens-Before Edges & Race Detector Triage Pack

An original Apache-2.0 Knowledge Image for Go engineers debugging concurrency bugs and data races: Go memory model happens-before guarantees (channels, mutexes, sync.Once, sync/atomic), classic slice/map/loop-variable race traps, reading `go test -race` stacks, and goroutine leak prevention.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `b08dc35a99e724a78aac32cb518b924fde951c5a579cc972fad8534e78b087e2` |
| State root | `sha256-df8145e2df613a3cf3a4293f4299bb497f996c0e176bfacf3d520c303f2fd152` |
| Bytes | 13393 |
| Chunks | 9 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `happens-before-synchronization-edges` | Goroutine creation, buffered/unbuffered channels, sync.Mutex, sync.Once, and sync/atomic |
| `classic-go-data-race-traps` | Concurrent map writes, shared slice backing arrays, torn interfaces, and WaitGroup ordering |
| `race-detector-triage-and-ci` | Interpreting WARNING: DATA RACE reports and CI race-testing discipline |
| `context-cancellation-and-goroutine-leaks` | Preventing blocked-channel goroutine leaks, defer cancel(), and errgroup |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/go-memory-model-race-pack/build.mjs
node examples/go-memory-model-race-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/go-memory-model-race-pack/verification/search.receipt.json \
  --pack examples/go-memory-model-race-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_e170886a97094563954c2bab",
  "byteSha256": "b08dc35a99e724a78aac32cb518b924fde951c5a579cc972fad8534e78b087e2",
  "stateRoot": "sha256-df8145e2df613a3cf3a4293f4299bb497f996c0e176bfacf3d520c303f2fd152",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/go-memory-model-race-pack/verification/search.receipt.json \
  --pack examples/go-memory-model-race-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-f1470751d5ca9b3199b3a5419188756fdc2ae49a3db5d45b0aa5ddc71b855f6c",
  "pack": {
    "byteSha256": "b08dc35a99e724a78aac32cb518b924fde951c5a579cc972fad8534e78b087e2",
    "stateRoot": "sha256-df8145e2df613a3cf3a4293f4299bb497f996c0e176bfacf3d520c303f2fd152"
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
