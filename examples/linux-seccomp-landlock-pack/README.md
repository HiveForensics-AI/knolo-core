# Linux seccomp-bpf & Landlock LSM Sandboxing Pack

An original Apache-2.0 Knowledge Image for systems and security engineers building in-process Linux sandboxes with seccomp-bpf and Landlock LSM: architecture verification and default-deny syscall allowlists, seccomp return actions and ptrace traps, Landlock ABI negotiation and ruleset stacking, and combined defense-in-depth sequencing.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `602c308b4d085593120800be0b51482d3f9bff2799e1338161e2cf612fee4996` |
| State root | `sha256-0c6e48bfad4938ddc578dfb8bfae7281b928c66cc7ba94ba2b2c9ca781138d3d` |
| Bytes | 16944 |
| Chunks | 12 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `seccomp-arch-and-allowlists` | Architecture verification and default-deny seccomp-bpf allowlists |
| `seccomp-actions-and-tsync` | SECCOMP_RET_KILL_PROCESS, TSYNC across threads, and audit logging |
| `landlock-abi-and-rulesets` | Landlock LSM ABI negotiation, filesystem rules, and network ports |
| `combined-sandbox-ordering` | Combining NO_NEW_PRIVS, Landlock, and seccomp in startup order |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/linux-seccomp-landlock-pack/build.mjs
node examples/linux-seccomp-landlock-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/linux-seccomp-landlock-pack/verification/search.receipt.json \
  --pack examples/linux-seccomp-landlock-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_1c70147298d74b659d4bcb00",
  "byteSha256": "602c308b4d085593120800be0b51482d3f9bff2799e1338161e2cf612fee4996",
  "stateRoot": "sha256-0c6e48bfad4938ddc578dfb8bfae7281b928c66cc7ba94ba2b2c9ca781138d3d",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/linux-seccomp-landlock-pack/verification/search.receipt.json \
  --pack examples/linux-seccomp-landlock-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-63605e117d64740a7479c3f1ca214bddde924fde355b2a98c47c777e52579b1a",
  "pack": {
    "byteSha256": "602c308b4d085593120800be0b51482d3f9bff2799e1338161e2cf612fee4996",
    "stateRoot": "sha256-0c6e48bfad4938ddc578dfb8bfae7281b928c66cc7ba94ba2b2c9ca781138d3d"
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
