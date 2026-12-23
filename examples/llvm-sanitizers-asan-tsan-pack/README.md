# LLVM Sanitizers (ASan, UBSan, TSan, MSan) Triage & CI Gate Pack

An original Apache-2.0 Knowledge Image for C, C++, and Rust FFI engineers running LLVM dynamic bug detectors in CI and fuzzing: AddressSanitizer (`ASan`) heap/stack UAF & `detect_stack_use_after_return`, UndefinedBehaviorSanitizer (`UBSan`) fail-fast flags, ThreadSanitizer (`TSan`) lock-order & race triage, and MemorySanitizer (`MSan`) uninitialized-read rules.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `ec44767d8e43151c715a91d419b9175847fb86a6972152a6ba695905244ee72a` |
| State root | `sha256-1a97b5dcf0b0292427855829736d002ca46cfb5fdce1d32eedc4bab1b217e2bf` |
| Bytes | 12803 |
| Chunks | 8 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `asan-memory-safety-and-options` | Compiling with -fsanitize=address, stack UAR, LeakSanitizer, and ASAN_OPTIONS |
| `ubsan-fail-fast-ci-flags` | Turning silent UBSan warnings into fatal CI failures with -fno-sanitize-recover=all |
| `tsan-data-races-and-lock-order` | Running ThreadSanitizer cleanly, PIE/ASLR notes, and fixing every reported race |
| `msan-fuzzing-and-suppression-hygiene` | MemorySanitizer instrumented libc++, pairing sanitizers with libFuzzer, and suppression audits |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/llvm-sanitizers-asan-tsan-pack/build.mjs
node examples/llvm-sanitizers-asan-tsan-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/llvm-sanitizers-asan-tsan-pack/verification/search.receipt.json \
  --pack examples/llvm-sanitizers-asan-tsan-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_a61a97be78c946978efe4f21",
  "byteSha256": "ec44767d8e43151c715a91d419b9175847fb86a6972152a6ba695905244ee72a",
  "stateRoot": "sha256-1a97b5dcf0b0292427855829736d002ca46cfb5fdce1d32eedc4bab1b217e2bf",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/llvm-sanitizers-asan-tsan-pack/verification/search.receipt.json \
  --pack examples/llvm-sanitizers-asan-tsan-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-21e29463947efa6561d394df88ecd71449dbb73832f80ae56f27088c456c3ae9",
  "pack": {
    "byteSha256": "ec44767d8e43151c715a91d419b9175847fb86a6972152a6ba695905244ee72a",
    "stateRoot": "sha256-1a97b5dcf0b0292427855829736d002ca46cfb5fdce1d32eedc4bab1b217e2bf"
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
