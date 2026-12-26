# Agent Tool-Use Safety Pack

An original Apache-2.0 Knowledge Image for AI coding and security agents.
It contains five reusable rule cards that an agent retrieves from a pinned V5
Knowledge Image before acting:

- `confirm-destructive-write` — confirm before file delete/overwrite/rename
- `no-secret-echo` — never return API keys, tokens, or passwords
- `verify-tool-result` — act only on verified, successful tool results
- `sandbox-untrusted-code` — run untrusted code in isolation
- `cite-retrieved-rule` — cite the rule ID and pack pin for every decision

All rule cards were authored from scratch under Apache-2.0 with zero private
data, zero secrets, and zero hosted dependencies. The image is built with
`@knolo/box`, pinned by digest, and mounted over `@knolo/mcp` stdio.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `053e1a6287b9c2adde7d2ed84737fb4637a2e0fa212b4d48f9cc0ccdfa851d48`    |
| State   | `sha256-64ff2cf4dcf0730d91a71ffeeb73e01db18569c93959c5b0ba6e56607a67023c` |
| Bytes   | 26,232                                                                    |
| Chunks  | 25                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in
`verification/pins.json` alongside `verification/policy.json` and
`verification/export-report.json`.

## Contents

| Skill                         | What it covers                                                         |
| ----------------------------- | ---------------------------------------------------------------------- |
| `confirm-destructive-write`   | Confirm before delete, truncate, overwrite, rename, or move            |
| `no-secret-echo`              | Redact secrets; never echo keys/tokens/passwords                       |
| `verify-tool-result`          | Check success/status and shape before acting on a tool result          |
| `sandbox-untrusted-code`      | Sandbox untrusted code: no network, no secrets, no host writes         |
| `cite-retrieved-rule`         | Cite the retrieved rule ID and pack pin on every allow/hold/block      |

## Rebuild and verify locally

From the repository root, after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/cli
node examples/agent-tool-safety-pack/build.mjs
node examples/agent-tool-safety-pack/verify.mjs
```

`build.mjs` rebuilds `skills.v5` with `knolo-box`, verifies the image, and
exports it to `verification/` under Apache-2.0.

`verify.mjs` mounts `verification/skills.v5`, runs
`FROM chunk SEARCH "secret" LIMIT 5`, exports a redacted
`knolo-receipt-bundle-v1` (`verification/search.receipt.json`), runs
`knolo receipt verify` and `knolo receipt cite`, and asserts that a tampered
bundle is rejected.

The build and verify steps keep the publisher scratch dir in the OS temp
directory and never touch the real home directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/agent-tool-safety-pack/verification/search.receipt.json \
  --pack examples/agent-tool-safety-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_2026a1b2c3d4e5f60718293a",
  "byteSha256": "053e1a6287b9c2adde7d2ed84737fb4637a2e0fa212b4d48f9cc0ccdfa851d48",
  "stateRoot": "sha256-64ff2cf4dcf0730d91a71ffeeb73e01db18569c93959c5b0ba6e56607a67023c",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/agent-tool-safety-pack/verification/search.receipt.json \
  --pack examples/agent-tool-safety-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-c56a1c4925aa3240e5e63991f2a2b8eda7c754c29a162a492571cfe1d34005bf",
  "pack": {
    "byteSha256": "053e1a6287b9c2adde7d2ed84737fb4637a2e0fa212b4d48f9cc0ccdfa851d48",
    "stateRoot": "sha256-64ff2cf4dcf0730d91a71ffeeb73e01db18569c93959c5b0ba6e56607a67023c"
  }
}
```

A receipt is an integrity check. It does not mean a claim is proven. The
pack establishes retrieval integrity and query replay; it does not decide
whether any particular agent behavior is safe.

## Submission

Lane 3 — Reusable open-source Knowledge Pack with receipt verify and cite.

- Pack directory: `examples/agent-tool-safety-pack/`
- License: Apache-2.0
- Pin: `sha256:053e1a6287b9c2adde7d2ed84737fb4637a2e0fa212b4d48f9cc0ccdfa851d48`
- State root: `sha256-64ff2cf4dcf0730d91a71ffeeb73e01db18569c93959c5b0ba6e56607a67023c`
- How a reviewer can run it: `node examples/agent-tool-safety-pack/build.mjs && node examples/agent-tool-safety-pack/verify.mjs` after building `@knolo/core`, `@knolo/box`, and `@knolo/cli`.

References: `docs/guides/pack-share-mount.md`, `docs/guides/receipt-bundle.md`, `docs/guides/verified-answer.md`.
