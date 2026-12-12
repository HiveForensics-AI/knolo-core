# Which payout totals should the agent request?

A fictional shop has a deposit of 7,193 fen. Eight ways of calculating it
fit exactly. For tomorrow's batch those same rules predict eight different
amounts. An agent could ask the seller for their entire statement. Here
it asks for **two historical totals**, A and B. Together they cost less
to disclose than D alone.

This is an offline [Knowledge Pack](../../docs/guides/pack-share-mount.md)
and a local decision procedure. The public image contains only two fictional
fee schedules. The query is one public shop name. The case file stays with
the caller. OpenAI Codex created and tested this original example for
@bobo20240624. Code, text, fixtures and outputs use the repository's
[Apache-2.0 license](../../LICENSE).

## Run from the repository root

Use a recent Node 24 and npm. After installation the example needs no network,
API key, model or account. All paths below refer to a source checkout.

```sh
npm ci
npm run build --workspace @knolo/box
npm run build --workspace @knolo/exchange
npm run build --workspace @knolo/mcp
node examples/payout-replay/rebuild.mjs
node --test examples/payout-replay/replay.test.mjs
node examples/payout-replay/replay.mjs
```

The last command prints `request`, the eight candidate amounts, IDs
`["A","B"]` and cost `"2"`. No request is sent. To simulate the reply,
make a copy of [example.json](example.json). Move A and B from `available`
to `history`, adding `"observedFen": 7652` to A and
`"observedFen": 5394` to B. Run `node examples/payout-replay/replay.mjs path/to/copy.json`.
The only surviving rule uses the original quote for refunds, rounds each row
and keeps the fee. The pending result is **6,707 fen**. Check it by hand.
The three converted rows round to 6,579, −183 and 325 fen. Subtract two
7-fen fees. Changing A to 7,653 instead reports `conflict`.

## What is verified

[terms.md](terms.md) is split at its two headings by `knolo-box build`.
[rebuild.mjs](rebuild.mjs) copies that file alone into a fresh directory,
disables all other scopes, opens the shared config with `@knolo/mcp` and
uses an in-memory MCP client for verify, search and get. It runs receipt
export with caller redaction, then verify and cite for both shops. The
query remains visible after redaction. No order, amount or local case ID
goes through MCP.

| Checked-in artifact | Pin |
| --- | --- |
| [files.v5](files.v5) SHA-256 | `193ededc48ee6d63cc6f42479e4ff38e9d05b48c7ec5a43aac25e5f30faf9823` |
| State root | `sha256-92b9bf427e32eaa1c883b509287d5879ae6fcd42d19ac1d10970724c3d0400aa` |
| [cedarshop.json](cedarshop.json) cite bundle digest | `sha256-42ef42b119f1e451b2462d14f489c96f71db6d1d962d31724ca5da9034ea2993` |

```sh
node packages/cli/bin/knolo.mjs receipt verify examples/payout-replay/cedarshop.json --pack examples/payout-replay/files.v5
node packages/cli/bin/knolo.mjs receipt cite examples/payout-replay/cedarshop.json --pack examples/payout-replay/files.v5
```

Verify returns `ok: true`, `integrity: record-and-replay` and `decision: allow`.
Cite returns `knolo-verified-answer-v1` with the three values above.
The image rebuild must match byte for byte. Fresh receipts include run
metadata, so their bundle digests can differ. Pass a new directory name to
`rebuild.mjs` to keep fresh copies.

Try `birchshop.json` in both CLI calls. It also verifies against the same
image. Now run the command below. It must exit nonzero with
`receipt is for a different shop`.

```sh
node examples/payout-replay/replay.mjs examples/payout-replay/example.json examples/payout-replay/birchshop.json
```

The consumer verifies the image pin and query replay, reads the complete
returned chunk by object ID and checks its shop against the local case
before taking the fee and scale from it. A receipt attests to retrieval.
It cannot establish that the chosen shop is relevant, a deposit happened
or any real processor uses these rules.

## How the planner chooses

- All inputs are safe integers. A row is `[saleCents]` or
  `[-refundCents, originalQuote]`. A quote is fen per US dollar.
  Multiplication and signed rounding use BigInt. Output amounts are strings.
- Keep only rules consistent with every observed total. For each surviving
  pair predicting different pending amounts, at least one requested batch
  must give different totals under the two rules. That condition is also
  sufficient. Two rules that agree on every reply will then agree on the
  pending amount.
- There are at most 28 pairs. Each available batch covers a subset. Dynamic
  programming keeps the cheapest set for each union, with ties resolved by
  count and then input order. Costs are illustrative positive weights chosen
  by the caller, with no monetary units or privacy guarantee.
- `determined` means all survivors agree on the amount, even if their rules
  differ. `ambiguous` means even all available totals cannot guarantee a
  unique prediction. The plan is for a single round of requests, assuming
  one unchanged rule and exact observations throughout.

The tests compare this search with exhaustive enumeration over 320 cases,
including ties and unattainable distinctions. They also cover a genuine
wrong-shop receipt, changed evidence, signed ties and inconsistent history.
See the [portable receipt guide](../../docs/guides/receipt-bundle.md) for
the underlying checks.
