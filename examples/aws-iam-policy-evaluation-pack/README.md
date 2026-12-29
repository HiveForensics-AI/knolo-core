# AWS IAM Policy Evaluation Logic, SCPs & Permission Boundaries Pack

An original Apache-2.0 Knowledge Image for cloud security engineers auditing AWS IAM authorization: same-account vs cross-account evaluation order, Service Control Policies (SCPs) and Resource Control Policies (RCPs), permission boundaries and session policies, and `NotAction`/`Condition` null-eval traps.

All notes were authored from scratch under Apache-2.0 with zero secrets, zero private data, zero `--allow-private`, and zero hosted vector database or external model dependencies. Build and receipt verification execute completely offline.

## Verified image pin

| Field | Value |
| --- | --- |
| Scope | `skills` |
| SHA-256 | `bc10dd0df1c356e64e1e22fd78d5d8f937816bd12ba8aa597ce2f368a500a31f` |
| State root | `sha256-79c6cb7c39cbca4cdab6a4d56748b7e0f3b15c843aa3462b70acfd4eaaa1f64d` |
| Bytes | 14324 |
| Chunks | 10 |
| License | Apache-2.0 |

The committed image is `verification/skills.v5`, pinned in `verification/pins.json` alongside `verification/policy.json` and `verification/export-report.json`.

## Contents

| Skill | Coverage |
| --- | --- |
| `same-account-vs-cross-account-eval` | Explicit Deny, default deny, and same-account vs cross-account intersection |
| `scps-rcps-and-permission-boundaries` | Intersection logic for SCPs, RCPs, permission boundaries, and session policies |
| `condition-operators-and-ifexists-traps` | ForAllValues vs ForAnyValue empty-set traps, Null checks, and IfExists |
| `passrole-and-escalation-auditing` | Auditing iam:PassRole, AssumeRole trust policies, and confused deputies |

## Rebuild and verify locally

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/aws-iam-policy-evaluation-pack/build.mjs
node examples/aws-iam-policy-evaluation-pack/smoke.mjs
```

`build.mjs` runs `knolo-box init`, `build`, `status`, `knolo verify`, and `knolo-box export --license Apache-2.0` inside an isolated temporary publisher home. `smoke.mjs` checks the Apache-2.0 license and README pin parity, verifies the committed sample receipt, mounts `verification/skills.v5` over the local `@knolo/mcp` stdio server, runs `knolo_search`, exports a fresh redacted receipt (`knolo receipt export --redact`), verifies and cites it (`knolo receipt verify` and `knolo receipt cite`), and confirms that tampering with `pack.byteSha256` fails integrity verification. Per-run smoke artifacts are written only to the OS temporary directory.

## Direct CLI verification output

```bash
node packages/cli/bin/knolo.mjs receipt verify \
  examples/aws-iam-policy-evaluation-pack/verification/search.receipt.json \
  --pack examples/aws-iam-policy-evaluation-pack/verification/skills.v5
```

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_1ecb564f68c14d0cb33ef3ff",
  "byteSha256": "bc10dd0df1c356e64e1e22fd78d5d8f937816bd12ba8aa597ce2f368a500a31f",
  "stateRoot": "sha256-79c6cb7c39cbca4cdab6a4d56748b7e0f3b15c843aa3462b70acfd4eaaa1f64d",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```bash
node packages/cli/bin/knolo.mjs receipt cite \
  examples/aws-iam-policy-evaluation-pack/verification/search.receipt.json \
  --pack examples/aws-iam-policy-evaluation-pack/verification/skills.v5
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-4acc653f439bd55ffb5946b7cf60f628c8fbaca83090c8c4ce47982a361195d3",
  "pack": {
    "byteSha256": "bc10dd0df1c356e64e1e22fd78d5d8f937816bd12ba8aa597ce2f368a500a31f",
    "stateRoot": "sha256-79c6cb7c39cbca4cdab6a4d56748b7e0f3b15c843aa3462b70acfd4eaaa1f64d"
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
