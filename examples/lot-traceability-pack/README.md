# Lot traceability: a two-stage evidence join

A cosmetic-quality alert says a plastic insert lot may produce the wrong
color in a fictional desktop organizer. A warehouse reviewer needs to find
the affected assembly batches, recorded dispatches and units still
unaccounted for. A substring match, a truncated query or a receipt for the
wrong lot must not silently expand or shrink that list.

This open pack contains seven original, synthetic source records under
`skills/`, including a procedure for reviewing the results. It has no
customer records, private transcripts, credentials, live inventory, or
hosted dependencies. The data, code and generated image are Apache-2.0.
This is a training workflow, not an inventory system or a real recall.

## Pinned image

| Field      | Value                                                                     |
| ---------- | ------------------------------------------------------------------------- |
| File       | `verification/skills.v5`                                                  |
| SHA-256    | `69cb6b7f6ee5139c76a3337154121ea8d592c26906cc5dca175a169adcf0a8ef`        |
| State root | `sha256-248d430f52ede60cf2ce4b8c9bc278a0c00d508289199273641c315d0864340c` |
| Size       | 8,617 bytes                                                               |
| Chunks     | 7                                                                         |

The Box export report records both pins and zero publish findings. The
pack policy allows only read/query on chunks for `box:reader`.

## Try the offline handoff

From repository root after installing workspace dependencies:

```bash
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node --test examples/lot-traceability-pack/smoke.mjs
```

The second reviewer can run without the MCP server, original source files,
producer home or producer's audit directory:

```bash
node examples/lot-traceability-pack/review.mjs
```

It needs only the files in `verification/` and built workspace packages.
The reviewer verifies and cites each portable receipt with the CLI, checks
the declared query plan and completeness against the pinned fixture, and
reads the verified byte ranges to recompute the exact lot-to-assembly and
assembly-to-dispatch joins. The fixed fixture contains short, complete
records; a truncated excerpt, saturated result limit, duplicate record or
impossible dispatch count fails closed. These checks are deliberately
domain-specific, not a general-purpose ledger or a proof of source truth.

To recreate the producer's shareable artifacts:

```bash
node examples/lot-traceability-pack/build.mjs
node examples/lot-traceability-pack/capture.mjs
node examples/lot-traceability-pack/review.mjs > examples/lot-traceability-pack/verification/review.json
```

`build.mjs` uses a fresh temporary Box publisher to export only open skills.
`capture.mjs` launches real MCP stdio and executes each step with
`knolo_search`, then exports redacted portable receipts via
`knolo receipt export`. The image bytes rebuild identically; receipt IDs
and timestamps change on recapture. All three scripts accept an optional
absolute output/input directory so a review doesn't need to overwrite the
committed artifacts.

## Expected results

| Lot          | Exact assembly IDs            | Recorded dispatches                   | Unaccounted units |
| ------------ | ----------------------------- | ------------------------------------- | ----------------- |
| LOTNOVA17    | ASSEMBLYBLUE44, ASSEMBLYRED31 | DISPATCHWEST9 (6), DISPATCHEAST8 (12) | 2                 |
| LOTNOVA170   | ASSEMBLYGREEN52               | DISPATCHGREEN2 (20)                   | 0                 |
| LOTUNKNOWN99 | No assembly records           | No recorded dispatches                | Unknown           |

The first two identifiers intentionally differ by just one digit. The
initial lexical query for LOTNOVA17 returns an additional near-match;
the exact-field join excludes it, without hiding the original evidence.
For LOTUNKNOWN99, the empty receipt is a verified negative lookup inside
this snapshot, not proof of no affected stock. Likewise the two unaccounted
units from LOTNOVA17 must not be assumed to be physically present anywhere.

`verification/review.json` contains the complete results plus the actual
`knolo receipt verify` and `knolo receipt cite` outputs for six queries.
For example, verify the first step directly:

```bash
node packages/cli/bin/knolo.mjs receipt verify examples/lot-traceability-pack/verification/LOTNOVA17.receipt.json --pack examples/lot-traceability-pack/verification/skills.v5
node packages/cli/bin/knolo.mjs receipt cite examples/lot-traceability-pack/verification/LOTNOVA17.receipt.json --pack examples/lot-traceability-pack/verification/skills.v5
```

The smoke also rebuilds the image, recaptures six fresh receipts, checks
that review reproduces the producer's decision, and rejects a tampered
result root, a valid receipt substituted from a different lot, and a
tampered image. No registry, model, API key or network service is involved.

A receipt is an integrity check. It does not mean a claim is proven.
For a general walkthrough, see [pack sharing](../../docs/guides/pack-share-mount.md),
[portable receipts](../../docs/guides/receipt-bundle.md) and
[verified answers](../../docs/guides/verified-answer.md).

## Compatibility with the challenge's published CLI 6.2.11

The six complete staging receipts use a newer redacted-record digest format
that CLI 6.2.11 predates. To demonstrate the published challenge workflow
without discarding that stronger integrity metadata, this pack also includes
one separate receipt, `verification/LOTNOVA17.cli-6.2.11.receipt.json`, and the
actual verification/citation output `verification/cli-6.2.11.review.json`.
It comes from the published MCP 0.2.4 and CLI 6.2.11, not from editing a newer
receipt. Its verified query plan, authorization and returned byte ranges
match the first staging receipt. The staging verifier also accepts it, and
labels its older redaction `legacy-redacted`.

To reproduce this specific receipt, install these exact published versions
in a separate directory (including the dependencies so npm does not select
the newer receipt format). Replace `/absolute/path/to/published-knolo` below
with your chosen directory outside the checkout.

```bash
npm install --prefix /absolute/path/to/published-knolo --save-exact @knolo/cli@6.2.11 @knolo/mcp@0.2.4 @knolo/tools@0.2.2 @knolo/core@6.2.4
node examples/lot-traceability-pack/capture.mjs examples/lot-traceability-pack/verification /absolute/path/to/published-knolo
node /absolute/path/to/published-knolo/node_modules/@knolo/cli/bin/knolo.mjs receipt verify examples/lot-traceability-pack/verification/LOTNOVA17.cli-6.2.11.receipt.json --pack examples/lot-traceability-pack/verification/skills.v5
node /absolute/path/to/published-knolo/node_modules/@knolo/cli/bin/knolo.mjs receipt cite examples/lot-traceability-pack/verification/LOTNOVA17.cli-6.2.11.receipt.json --pack examples/lot-traceability-pack/verification/skills.v5
```

This optional capture writes only the compatibility receipt and its review;
it does not overwrite the six staging receipts. Package installation needs
registry access, but the capture, verify and cite steps are local.
