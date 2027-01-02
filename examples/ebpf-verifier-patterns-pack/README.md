# Linux eBPF Verifier Bounds & Map-Safety Patterns Pack

An original Apache-2.0 Knowledge Image for kernel/systems engineers writing XDP, TC, kprobe, and tracepoint eBPF programs: packet bounds verification against data_end, bounded loops and verifier complexity budgets, map lookup null checks and spinlocks, and ringbuf vs perfbuf + CO-RE relocations.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field      | Value                                                                     |
| ---------- | ------------------------------------------------------------------------- |
| Scope      | `skills`                                                                  |
| SHA-256    | `042de2bb4e9407d97c5c9e8d033a78b72da7121f3cf15d0a14b934e35c451945`        |
| State root | `sha256-7d7ee4ae29ab039b46a744746b37e48774ecbfc5162bfff9bb35bd498d7bb75e` |
| Bytes      | 16490                                                                     |
| Chunks     | 12                                                                        |
| License    | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill                            | Coverage                                                            |
| -------------------------------- | ------------------------------------------------------------------- |
| `packet-bounds-and-pointer-math` | Packet pointer bounds checks against data_end and register spilling |
| `bounded-loops-and-complexity`   | Bounded loops, bpf_loop, stack limits, and instruction budget       |
| `map-safety-and-concurrency`     | Map lookup null checks, per-CPU maps, atomics, and spinlocks        |
| `ringbuf-and-core-portability`   | BPF Ringbuf vs Perfbuf and CO-RE BTF relocations                    |

## Pinned published packages

When mounting this image outside the monorepo, pin the published Knolo packages:

- `@knolo/mcp@0.2.6`
- `@knolo/cli@6.2.13`
- `@knolo/box@0.1.4`
- `@knolo/core@6.2.7`

```bash
npx -y @knolo/mcp@0.2.6 --config /absolute/path/to/knolo-mcp.json
```

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/ebpf-verifier-patterns-pack/build.mjs
node --test examples/ebpf-verifier-patterns-pack/smoke.mjs
node examples/ebpf-verifier-patterns-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license, `@knolo/mcp@0.2.6` pin, and README pin parity, verifies the committed sample receipt, checks missing-config fail-closed handling, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server (`knolo_status`, `knolo_verify`, `knolo_search`), exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/ebpf-verifier-patterns-pack/verification/search.receipt.json \
  --pack examples/ebpf-verifier-patterns-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_75ed5075a4164f0e81e5fd73",
  "byteSha256": "042de2bb4e9407d97c5c9e8d033a78b72da7121f3cf15d0a14b934e35c451945",
  "stateRoot": "sha256-7d7ee4ae29ab039b46a744746b37e48774ecbfc5162bfff9bb35bd498d7bb75e",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/ebpf-verifier-patterns-pack/verification/search.receipt.json \
  --pack examples/ebpf-verifier-patterns-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-e6a440cec77792328e5d1a4252d6eae000934facac4f67749f5d94a3344f719e",
  "pack": {
    "byteSha256": "042de2bb4e9407d97c5c9e8d033a78b72da7121f3cf15d0a14b934e35c451945",
    "stateRoot": "sha256-7d7ee4ae29ab039b46a744746b37e48774ecbfc5162bfff9bb35bd498d7bb75e"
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
