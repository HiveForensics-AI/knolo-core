# Sales reconciliation pack

An original, synthetic knowledge pack for agents reviewing sales CSV reports.
It covers source preservation, duplicate identifiers, currency, refunds,
exclusion counts and reconciliation of monthly and product totals. The notes
describe review procedures and contain no customer records.

The skill text is offered under Apache-2.0, as described in the repository
license. A matching image digest establishes integrity and does not establish
that a sales claim is true.

## Local build

Set `KNOLO_TOOLS` to the absolute path of an isolated directory containing
the published `@knolo/box`, `@knolo/cli` and `@knolo/core` packages.
Then run `node examples/sales-reconciliation-pack/build.mjs` from the
repository root. The script refuses to overwrite an existing verification
directory. Receipt verification is a separate step.

Run the synthetic example tests with
`node --test examples/sales-reconciliation-pack/reconcile.test.mjs`.
The example accepts parsed rows, uses two-decimal amounts, and supports INR,
USD and EUR. The caller declares the currency and refund policy. Row numbers refer to data
rows, starting at one. It does not read or modify customer files.

After building the image, run
`node examples/sales-reconciliation-pack/verify.mjs` to check the pin,
query receipt and tamper rejection locally. The verifier creates a temporary
synthetic receipt and prints its location. Review generated files for private
information before sharing.

## Read-only MCP verification

With KNOLO_TOOLS set to the isolated tools directory, run
`node examples/sales-reconciliation-pack/mcp-smoke.mjs` after building.
It mounts the pinned image locally, searches for currency guidance, exports
a redacted receipt and verifies and cites it. No model or network is used.

The verification directory contains the pinned image and policy, the actual
local search receipt, and the output of receipt verify and receipt cite.
The receipt establishes integrity and authorization for the query. It does
not establish customer demand or the truth of a sales claim.

Verified with @knolo/box 0.1.3, @knolo/cli 6.2.12, @knolo/core 6.2.6 and
the box dependency @knolo/mcp 0.2.5. The included license is Apache-2.0.

## Worked example and evidence

The sales-reconciliation skill includes fictional INR rows with duplicate IDs,
an invalid date, a missing product and a refund. Its worked totals are checked
against the same reconciliation code used by the example.

Run both test files with
`node --test examples/sales-reconciliation-pack/reconcile.test.mjs examples/sales-reconciliation-pack/worked-example.test.mjs`.

After building, `node examples/sales-reconciliation-pack/mcp-smoke.mjs` mounts
the image and verifies a new local search receipt in a temporary directory.
The shipped receipt and verify/cite outputs were generated from an actual
local MCP search with the optional `--save-evidence` flag on a fresh build.
That flag writes new evidence files and must only be used when those files
do not already exist. The separate verify.mjs check exercises tamper rejection
using a synthetic receipt.
