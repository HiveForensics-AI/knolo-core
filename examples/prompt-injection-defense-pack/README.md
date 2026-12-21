# Prompt Injection Defense Pack

An original Apache-2.0 Knowledge Image for AI agents and security reviewers
who defend tool-using assistants against prompt injection. It covers five
practical boundaries: direct versus indirect injection, MCP and tool
poisoning, retrieval and memory laundering, host-enforced approval for side
effects, and detection with a response playbook.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Scope   | `skills`                                                                  |
| SHA-256 | `6e9136ed1eb157206f805776afe29ec942e9845492e361a5113d094d0d0b977a`        |
| State   | `sha256-99ee440035b1dc8bb569037765dfb23230ff9fd56f5b54876953e25e3787de73` |
| Bytes   | 26,001                                                                    |
| Chunks  | 20                                                                        |
| License | Apache-2.0                                                                |

The committed image is `verification/skills.v5`, pinned in
`verification/pins.json` alongside `verification/policy.json` and
`verification/export-report.json`.

## Contents

| Skill                                 | What it covers                                                                       |
| ------------------------------------- | ------------------------------------------------------------------------------------ |
| `direct-and-indirect-injection`       | Instruction/data separation, spotlighting limits, provenance labels, channel testing |
| `tool-poisoning-and-trust`            | MCP metadata poisoning, rug pulls, pinned manifests, per-server credentials          |
| `retrieval-and-memory-laundering`     | Trust tiers, read-only retrieval, digest pins, revocation, receipt provenance        |
| `approval-and-side-effect-boundaries` | Impact tiers, host-enforced approvals, capability binding, idempotent writes         |
| `detection-and-incident-response`     | Tool-call logging, canaries, regression suites, disabling servers, revoking secrets  |

## Rebuild and verify locally

From the repository root, after building workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/cli
node examples/prompt-injection-defense-pack/build.mjs
node examples/prompt-injection-defense-pack/verify.mjs
```

`verify.mjs` mounts `verification/skills.v5`, executes
`FROM chunk SEARCH "poisoning" LIMIT 5`, exports a redacted
`knolo-receipt-bundle-v1` (`verification/search.receipt.json`), runs
`knolo receipt verify` and `knolo receipt cite`, and asserts that a tampered
bundle is rejected. It also refreshes the committed report files under
`verification/`.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/prompt-injection-defense-pack/verification/search.receipt.json \
  --pack examples/prompt-injection-defense-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_2026a1b2c3d4e5f60718293b",
  "byteSha256": "6e9136ed1eb157206f805776afe29ec942e9845492e361a5113d094d0d0b977a",
  "stateRoot": "sha256-99ee440035b1dc8bb569037765dfb23230ff9fd56f5b54876953e25e3787de73",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/prompt-injection-defense-pack/verification/search.receipt.json \
  --pack examples/prompt-injection-defense-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-e396b86dd3023ed271cad06d416971bb0eae34c0cf69e0a2df4eb8f9c781185f",
  "pack": {
    "byteSha256": "6e9136ed1eb157206f805776afe29ec942e9845492e361a5113d094d0d0b977a",
    "stateRoot": "sha256-99ee440035b1dc8bb569037765dfb23230ff9fd56f5b54876953e25e3787de73"
  }
}
```

A receipt is an integrity check. It does not mean a claim is proven.
