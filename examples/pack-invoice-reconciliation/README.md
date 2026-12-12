# Invoice-reconciliation knowledge pack

A small, local Apache-2.0 pack of decision rules for reviewing bank statement
rows against invoices. It uses fictional examples, not bank data or accounting
records. It does not import transactions, post payments, or change any ledger.

| Probe | Expected answer from the pack |
| --- | --- |
| Statement row replay | T-11 counts once across overlapping exports; distinct T-12 counts separately. Total: EUR 50.00. |
| Split payment | INV-71 has received EUR 120.00 of EUR 125.00. EUR 5.00 remains open. |
| Amount collision | The same payer has two EUR 85.00 invoices. Leave R-81 unallocated pending evidence. |

The image was built from the three local [skills](skills/). Its SHA-256 is
`ff3d1faba55aec323f8e22758402e9c99a0c9a41a7046adf3e2b213e7bdd7042`; its
state root is
`sha256-406e660302119b4c334a7e1b158b017d91a4c9d01d1f35480b7434d1218deea4`.

## Verify a shipped receipt without building the workspace

From the repository root, use the published Knolo CLI to check the
split-payment example. The first invocation may download the pinned CLI from
npm; verifying the receipt itself needs only the local files, not a Hub
account or model.

```sh
v=examples/pack-invoice-reconciliation/verification
npm exec --yes --package=@knolo/cli@6.2.11 -- knolo receipt verify "$v/split.receipt.json" --pack "$v/skills.v5"
npm exec --yes --package=@knolo/cli@6.2.11 -- knolo receipt cite "$v/split.receipt.json" --pack "$v/skills.v5"
```

Compare the two results with [split.verify.json](verification/split.verify.json)
and [split.cite.json](verification/split.cite.json). Use the committed receipt
unchanged to reproduce the published citation.

## Build and replay offline

From the repository root with its locked dependencies installed (Node 24):

```sh
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/pack-invoice-reconciliation/smoke.mjs
```

The smoke uses temporary publisher and reader directories. It builds twice
and checks that both pins match, exports the V5 image, mounts it with the CLI,
and searches through the real stdio MCP server. For each probe it checks that
the expected guidance is in the returned text and runs
`knolo receipt export --redact`, `knolo receipt verify` and
`knolo receipt cite`. Changing the recorded query term must fail verification.
No Hub account, hosted model, or live ledger is used.

To keep the image and redacted bundles, pass the path to a **new** directory as
the sole argument. The committed [verification files](verification/) show
`ok: true`, `record-and-replay`, and `redactedCaller: true` for all three cases.
A fresh run reproduces the image digest and state root, but receipt IDs and
bundle digests vary because they describe each actual run.

A receipt establishes what was retrieved from this pinned example. It does
not prove a real invoice was paid, certify the arithmetic of an outside
system, or authorize a ledger update.
