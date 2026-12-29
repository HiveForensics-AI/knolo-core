# Python asyncio TaskGroup Cancellation & Shielding Pitfalls Pack

An original Apache-2.0 Knowledge Image for Python engineers writing reliable async services: `CancelledError` BaseException rules and never swallowing cancellation, `asyncio.TaskGroup` ExceptionGroup semantics, `asyncio.shield()` and unreferenced task GC traps, and blocking-loop detection.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `645f60543ddab314016f52044220eaded22f390667bd03e068ca093a4c733046` |
| State root | `sha256-65683d81dff275907bc7d4dbcd3953935b8dd32ec032c059362c691b4b8d4070` |
| Bytes | 12751 |
| Chunks | 9 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `cancellederror-and-cleanup-semantics` | CancelledError inherits from BaseException, re-raising rules, and try/finally cleanup |
| `taskgroup-and-exceptiongroup` | Structured concurrency with asyncio.TaskGroup, sibling cancellation, and except* |
| `shield-and-background-task-gc` | Fire-and-forget task garbage collection trap and safe asyncio.shield() usage |
| `blocking-calls-and-thread-offload` | Detecting blocking I/O on the event loop, asyncio.to_thread, and loop debugging |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/python-asyncio-cancellation-pack/build.mjs
node examples/python-asyncio-cancellation-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/python-asyncio-cancellation-pack/verification/search.receipt.json \
  --pack examples/python-asyncio-cancellation-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_d6e6982b1d6f4c2883e90e09",
  "byteSha256": "645f60543ddab314016f52044220eaded22f390667bd03e068ca093a4c733046",
  "stateRoot": "sha256-65683d81dff275907bc7d4dbcd3953935b8dd32ec032c059362c691b4b8d4070",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/python-asyncio-cancellation-pack/verification/search.receipt.json \
  --pack examples/python-asyncio-cancellation-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-42f75fcd6d6df9d023cf84ae973189bcfac4b339e695862c72e692b3a0d19a5b",
  "pack": {
    "byteSha256": "645f60543ddab314016f52044220eaded22f390667bd03e068ca093a4c733046",
    "stateRoot": "sha256-65683d81dff275907bc7d4dbcd3953935b8dd32ec032c059362c691b4b8d4070"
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
