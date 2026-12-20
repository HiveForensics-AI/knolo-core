# GitHub Actions Security Pack

An Apache-2.0 Knowledge Image for AI coding agents that author or review
`.github/workflows/*.yml` files. It covers five recurring CI supply-chain
failure modes: mutable action tags, unsafe `pull_request_target` checkouts,
shell/PowerShell script injection from event expressions, over-broad
`GITHUB_TOKEN` permissions, and cache/artifact isolation.

No model calls, no external network access, and no private data are used.
A receipt is an integrity check over retrieval from the pinned image; it does
not mean a claim is proven.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `7acb91b5e408360fd3b0e53eff37677e730261d089e254938a933c28a30b99d5`        |
| State   | `sha256-3d8c8f0af655cb3c61abadbd61c2274a21b33aa04b0bcdab52faf44375076669` |
| Bytes   | 20789                                                                     |
| Chunks  | 16                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`; `verification/pins.json`
records the same pin and `verification/export-report.json` records the clean
`knolo-box export --license Apache-2.0` check (zero findings).

## Contents

| Skill                              | What it covers                                                               |
| ---------------------------------- | ---------------------------------------------------------------------------- |
| `gha-pin-actions-by-sha`           | 40-char commit SHA pinning and `persist-credentials: false` on checkout      |
| `gha-pull-request-target`          | Avoiding fork checkout in `pull_request_target`; two-workflow artifact split |
| `gha-script-injection`             | Passing untrusted `github.event.*` fields through `env:` instead of `run:`   |
| `gha-least-privilege-token`        | Top-level `permissions: {}` with per-job minimal write scopes                |
| `gha-cache-and-artifact-isolation` | Lockfile-bound cache keys and safe parsing of `workflow_run` artifacts       |

## Verify and run the offline smoke test

From the repository root, after building the workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/github-actions-security-pack/smoke.mjs
```

`smoke.mjs` verifies the committed image against `verification/pins.json`,
replays `knolo receipt verify` and `knolo receipt cite` against
`verification/search.receipt.json`, confirms a 1-bit modified image fails
verification closed, and runs a live stdio MCP search followed by
`knolo receipt export --redact`, `verify`, and `cite`.

## Rebuild from source

```bash
node examples/github-actions-security-pack/build.mjs
```

## Verify and cite the committed receipt directly

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/github-actions-security-pack/verification/search.receipt.json \
  --pack examples/github-actions-security-pack/verification/skills.v5

node packages/cli/bin/knolo.mjs receipt cite \
  examples/github-actions-security-pack/verification/search.receipt.json \
  --pack examples/github-actions-security-pack/verification/skills.v5
```

### Recorded `knolo receipt verify` output

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_35104c17416f481a8acd226c",
  "byteSha256": "7acb91b5e408360fd3b0e53eff37677e730261d089e254938a933c28a30b99d5",
  "stateRoot": "sha256-3d8c8f0af655cb3c61abadbd61c2274a21b33aa04b0bcdab52faf44375076669",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

### Recorded `knolo receipt cite` output

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-d020eb547ebb536aa701060ea9ff95d286ed049f8a374aa6f76f664315ee65ce",
  "pack": {
    "byteSha256": "7acb91b5e408360fd3b0e53eff37677e730261d089e254938a933c28a30b99d5",
    "stateRoot": "sha256-3d8c8f0af655cb3c61abadbd61c2274a21b33aa04b0bcdab52faf44375076669"
  }
}
```

## License

Apache-2.0.
