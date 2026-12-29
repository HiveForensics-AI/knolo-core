# Linux cgroup v2 CPU Throttling, Memory High/Max & PSI Diagnostics Pack

An original Apache-2.0 Knowledge Image for Linux SRE and container engineers diagnosing cgroup v2 resource contention: `cpu.max` CFS quota throttling vs `cpu.weight`, `memory.high` vs `memory.max` and OOM-kill / page-cache accounting, `pids.max` and `io.max` isolation, and reading Pressure Stall Information (`PSI` `some`/`full`).

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `c06b172f31616c6ef79713a071ff3deb2bfeb22ba1456b5a803b2fc7205cf5a7` |
| State root | `sha256-e3c56727f7f239b5414d83179ed44c2fdc1261bae4e89db57492f7c6949ca64a` |
| Bytes | 12358 |
| Chunks | 8 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `cpu-max-throttling-vs-cpu-weight` | Diagnosing CFS quota tail-latency spikes in cpu.stat vs proportional cpu.weight |
| `memory-high-max-and-oom-events` | memory.high soft throttling, memory.max hard OOM, page cache accounting, and oom.group |
| `psi-pressure-stall-information` | Interpreting cpu.pressure, memory.pressure, and io.pressure (some vs full) |
| `pids-io-and-unified-hierarchy` | Enforcing pids.max against fork bombs, io.max / io.weight, and unified hierarchy rules |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/linux-cgroup-v2-limits-pack/build.mjs
node examples/linux-cgroup-v2-limits-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/linux-cgroup-v2-limits-pack/verification/search.receipt.json \
  --pack examples/linux-cgroup-v2-limits-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_c284aeecb59b47fa8fa5402e",
  "byteSha256": "c06b172f31616c6ef79713a071ff3deb2bfeb22ba1456b5a803b2fc7205cf5a7",
  "stateRoot": "sha256-e3c56727f7f239b5414d83179ed44c2fdc1261bae4e89db57492f7c6949ca64a",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/linux-cgroup-v2-limits-pack/verification/search.receipt.json \
  --pack examples/linux-cgroup-v2-limits-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-1d86591a274d29fb3cf02f95b9e617f4af439c4b2707833a307a3ce0076e3dfa",
  "pack": {
    "byteSha256": "c06b172f31616c6ef79713a071ff3deb2bfeb22ba1456b5a803b2fc7205cf5a7",
    "stateRoot": "sha256-e3c56727f7f239b5414d83179ed44c2fdc1261bae4e89db57492f7c6949ca64a"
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
