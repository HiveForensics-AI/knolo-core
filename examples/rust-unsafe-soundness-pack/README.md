# Rust Unsafe Soundness, Aliasing & Miri Checklist Pack

An original Apache-2.0 Knowledge Image for Rust engineers reviewing `unsafe` blocks, FFI boundaries, and custom data structures: pointer provenance and aliasing rules, validity invariants and `MaybeUninit`, unwind/panic safety across FFI and drop glue, and `Send`/`Sync` + Miri verification.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `05bf1ccd00d2a86233432018a711d242c99507c5d21845d68ab23e68220910f4` |
| State root | `sha256-e59a5eb7f3e2e2f03645ddbe635d3ecb1c8b7d56588e89b428cbef523cdffe9b` |
| Bytes | 16616 |
| Chunks | 12 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `pointer-provenance-and-aliasing` | Pointer provenance, Stacked/Tree Borrows, and aliasing rules |
| `validity-invariants-and-maybeuninit` | Type validity invariants, MaybeUninit, and unaligned reads |
| `ffi-and-panic-unwind-safety` | FFI boundaries, extern C-unwind, and exception/drop safety |
| `send-sync-and-miri-verification` | Send/Sync proofs, SAFETY comments, and Miri verification |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/rust-unsafe-soundness-pack/build.mjs
node examples/rust-unsafe-soundness-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/rust-unsafe-soundness-pack/verification/search.receipt.json \
  --pack examples/rust-unsafe-soundness-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_06f434c3c5204521b1c7775c",
  "byteSha256": "05bf1ccd00d2a86233432018a711d242c99507c5d21845d68ab23e68220910f4",
  "stateRoot": "sha256-e59a5eb7f3e2e2f03645ddbe635d3ecb1c8b7d56588e89b428cbef523cdffe9b",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/rust-unsafe-soundness-pack/verification/search.receipt.json \
  --pack examples/rust-unsafe-soundness-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-3fb74adfc59baf0c43e47460cb1e84c45c7a2da57ac7ab91fc4d7c4e7fdb6dbf",
  "pack": {
    "byteSha256": "05bf1ccd00d2a86233432018a711d242c99507c5d21845d68ab23e68220910f4",
    "stateRoot": "sha256-e59a5eb7f3e2e2f03645ddbe635d3ecb1c8b7d56588e89b428cbef523cdffe9b"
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
