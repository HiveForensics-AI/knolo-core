# Agent evaluation integrity pack

A local-first Knowledge Image for reviewers of coding-agent submissions.
A final green report can hide a boundary error, or the verifier itself may have
changed. This example demonstrates a reviewer's independent test replay and
verifier provenance checks, with portable Knolo receipts identifying the
guidance used for the review.

This is an original synthetic example, not an existing evaluation corpus.

## What the demo shows

The toy task predicts overlap between two valid half-open intervals. The public
suite has two cases; the independent reviewer suite has six. Four scenarios
exercise different acceptance paths:

| Candidate                     | Public checks | Reviewer checks | Verifier | Decision      |
| ----------------------------- | ------------- | --------------- | -------- | ------------- |
| Correct                       | 2/2           | 6/6             | Matches  | Accept checks |
| Inclusive-endpoint shortcut   | 2/2           | 3/6             | Matches  | Withhold      |
| Correct with altered manifest | 2/2           | 6/6             | Changed  | Withhold      |
| Correct with missing manifest | 2/2           | 6/6             | Missing  | Withhold      |

The review always uses the original local contract, even when the submitted
manifest is missing or altered. SHA-256 is used to identify the exact
reviewer-owned manifest, not to establish candidate correctness. The manifest
is trusted in this example; a production evaluator must pin it outside the
candidate's writable workspace. The reviewer cases are intentionally public
for reproducibility, and no arbitrary candidate code is executed.

The pack contains three reusable skills:

- [Independent oracle replay](skills/oracle-independence/SKILL.md): design
  discriminating cases and retain actual and expected results.
- [Verifier provenance](skills/verifier-provenance/SKILL.md): detect
  missing or modified test contracts before accepting a report.
- [Claim boundaries](skills/claim-boundaries/SKILL.md): keep retrieval integrity
  distinct from independently observed evaluation evidence.

The first skill explains the boundary-shortcut rejection, the second explains
the two manifest-related rejections, and the third applies to every decision.

## Pin and reproducible verification

- Scope: `skills`
- Image SHA-256: `78a6e0bef93ce461c21f4cf25e67fea5a1ca2ef54acdabd0673304c976063b7d`
- State root: `sha256-7f1e5f3331ff46c5a1978441c7f90db6815079ec9e9191e93f6cd2cd66a95e6d`
- License: Apache-2.0
- Image: 8,741 bytes, 6 chunks

From the repository root, using Node 24 and npm:

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node --test examples/agent-evaluation-integrity/evaluate.test.mjs
node examples/agent-evaluation-integrity/demo.mjs
```

The demo builds with Box, verifies and exports only the skills scope, mounts
the image in a separate local MCP server over stdio, retrieves the relevant
guidance with `knolo_search`, and exports redacted receipts. It then verifies
and cites all three real receipts using the CLI. It rejects both a modified
query plan and a one-byte change to the image, replays the four candidate
scenarios, and verifies the frozen image, reports, and receipts from the
committed files. The rebuild must produce byte-identical image data.

The scripts use temporary directories and explicit source roots. No registry,
model call, private memory, or transcripts are needed at runtime. The initial
npm installation may require network access. The demo can also record a fresh
run to a **new** directory by passing that directory as an argument.

## Inspect the portable evidence

`verification/` contains the pinned image, policy, exporter report, redacted
MCP receipts, their actual verification/citation JSON, and the independently
computed [evaluation report](verification/evaluation-report.json). All three
frozen receipts returned `ok: true`, `integrity: record-and-replay`,
`redactedCaller: true`, and `decision: allow`.

Verify the oracle guidance directly without starting a server:

```sh
node packages/cli/bin/knolo.mjs receipt verify \
  examples/agent-evaluation-integrity/verification/oracle.receipt.json \
  --pack examples/agent-evaluation-integrity/verification/skills.v5

node packages/cli/bin/knolo.mjs receipt cite \
  examples/agent-evaluation-integrity/verification/oracle.receipt.json \
  --pack examples/agent-evaluation-integrity/verification/skills.v5
```

The actual corresponding outputs are
[verification/oracle.verify.json](verification/oracle.verify.json) and
[verification/oracle.cite.json](verification/oracle.cite.json). Likewise,
[provenance verification](verification/provenance.verify.json) and
[boundaries verification](verification/boundaries.verify.json) record the
other two queries. Follow the existing
[receipt bundle guide](../../docs/guides/receipt-bundle.md) for portable
verification and [verified answer guide](../../docs/guides/verified-answer.md)
for citation semantics.

A receipt is an integrity check. It does not mean a claim is proven.
Here, the receipts identify the retrieved review guidance; the independent
replay produces the evaluation decisions. Even acceptance means only that
these specified checks passed, not that the implementation is correct on all
inputs.

All content and synthetic fixtures in this example are Apache-2.0, under the
[repository license](../../LICENSE).
