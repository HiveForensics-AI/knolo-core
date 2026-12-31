# Biomedical evidence audit pack

An Apache-2.0, local-first reference for research agents reviewing quantitative mass spectrometry and predictive biomarker studies. This example is a Lane 3 contribution to the [Knolo challenge](https://github.com/HiveForensics-AI/knolo-core/issues/294) and a two-member composition example for [#308](https://github.com/HiveForensics-AI/knolo-core/issues/308).

## Why compose separate packs?

Two independent upstream checklists address different failure modes: analytical release (`ms-qc`) and donor-isolated model validation (`validation`). A third image (`decision`) contains a combined release rule and a fully synthetic, 24-donor example. The case deliberately contains both donor leakage and perfect batch confounding; the example advises abstaining from a validated biomarker claim. These are common and consequential issues in computational biology, and the example lets agents retrieve the rationale for each gate separately. It contains no patient data or private material.

The composition sidecar cites both upstream images without rewriting them. The unsigned `cited` attestation is a statement about the composition, not a scientific certification. The local MCP server returns real query receipts against each independently pinned image. The portable citation verifies the bundle and image; it does not prove the scientific claim or the answer text. The combined decision is illustrative, not clinical advice, not a medical device, and not an experimental result.

## Run locally

From the repository root, after installing workspace dependencies (Node 24 recommended):

```bash
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/exchange
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node --test examples/biomedical-audit-pack/audit.test.mjs
node examples/biomedical-audit-pack/run.mjs
node examples/biomedical-audit-pack/verify.mjs
```

The six design tests cover each failure mode separately, both together, absence of both, malformed manifests and row-order invariance. The decision is either ABSTAIN or NO_FLAGS_IN_SCOPE, never an assertion of validation. A separate real MCP retrieval receipt is required for each supporting gate. The run script builds three fresh skills-only images under isolated temporary homes, exports them under Apache-2.0, composes two sources, verifies an attestation, mounts all three over local stdio MCP, queries each pack, exports a redacted receipt, verifies and cites it. It also independently corrupts each copied composition member, requires verification to fail, restores it, rejects each receipt against an unrelated pack, and checks that all original image bytes remain unchanged. The verify script verifies the fixed artifacts under `verification/` without rebuilding them or contacting a registry.

To retain a new run, specify a **new, non-existing directory**:

```bash
node examples/biomedical-audit-pack/run.mjs /tmp/biomedical-audit-output
node examples/biomedical-audit-pack/verify.mjs /tmp/biomedical-audit-output
```

Only the generated demo files are exported; no user memories, transcripts, credentials, remote services, or language model calls are involved. The source checklists are original text under Apache-2.0; linked references are reading suggestions and retain their own rights. The contribution was prepared with AI assistance.

## Fixed verification artifacts

The checked-in `verification/report.json` lists each image SHA-256, state root and receipt digest, plus the computed synthetic study design audit. Each `.verify.json` and `.citation.json` is direct CLI output; `.receipt.json` is the redacted, replayable query bundle. The composition directory contains its material members and attestation. Tested against the checked-out workspace CLI 6.2.14, Box 0.1.4, MCP 0.2.7 and core 6.2.8. All three fixed receipts were also verified and cited successfully with the published challenge CLI 6.2.11. Independently rebuilding the images in fresh temporary homes produced identical image hashes and state roots; receipt digests may differ between fresh queries.

## Verify one portable receipt by hand

```bash
node packages/cli/bin/knolo.mjs receipt verify examples/biomedical-audit-pack/verification/decision.receipt.json --pack examples/biomedical-audit-pack/verification/decision.v5
node packages/cli/bin/knolo.mjs receipt cite examples/biomedical-audit-pack/verification/decision.receipt.json --pack examples/biomedical-audit-pack/verification/decision.v5
```

See the existing [composition guide](../../docs/guides/compose-packs.md), [portable receipt guide](../../docs/guides/receipt-bundle.md), and [verified answer guide](../../docs/guides/verified-answer.md) for the underlying formats.
