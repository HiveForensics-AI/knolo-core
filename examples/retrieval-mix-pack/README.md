# Which search index wins?

Linden returns the target article first on 77% of prompts. Juniper scores
63%. Yet Juniper wins on **both** kinds of prompt. This offline example
lets an agent explain the reversal using two independently replayable
receipts. All observations are synthetic. The pack, examples and data
are available under [Apache-2.0](../../LICENSE).

| Test set | Exact title | Paraphrase | Observed | Equal mix |
| -------- | ----------- | ---------- | -------- | --------- |
| Juniper  | 9/10        | 54/90      | 63%      | 75%       |
| Linden   | 72/90       | 5/10       | 77%      | 65%       |

Linden received more of the easier prompts. The observed column divides
total hits by total queries. The equal mix column averages the two group
rates with the same weights for each system. This is Simpson's paradox.
The 50/50 workload is hypothetical. It does not establish which index
would improve a real deployment.

## Reproduce from the repository root

After `npm ci` and `npm run build`, the following commands work offline.

```sh
node --test examples/retrieval-mix-pack/metrics.test.mjs
node examples/retrieval-mix-pack/smoke.mjs
```

The smoke test builds the [three source notes](skills/) with Knolo Box,
exports only skills and mounts the pinned image in `@knolo/mcp` over
an in-memory MCP transport. It searches for `Juniper paraphrase queries`
and `Linden paraphrase queries`, reads the matching chunks with
`knolo_get` and computes both rankings directly from the retrieved counts.
Each `knolo_search` yields a new receipt. The test exports both with
`--redact`, verifies and cites them, then repeats verification and citation
on the [saved bundles](proof/) and compares the [CLI reports](proof/reports.json).
The receipt covers the search and its returned object. The arithmetic and
the interpretation require separate checks.

## Reuse the image or check one citation

Pass an unused directory name to retain the image and read policy.
The default run leaves the checkout unchanged.

```sh
node examples/retrieval-mix-pack/smoke.mjs harbor-export
node packages/cli/bin/knolo.mjs receipt verify examples/retrieval-mix-pack/proof/juniper.receipt.json --pack harbor-export/skills.v5
node packages/cli/bin/knolo.mjs receipt cite examples/retrieval-mix-pack/proof/juniper.receipt.json --pack harbor-export/skills.v5
```

Use the [mount guide](../../docs/guides/pack-share-mount.md) to attach
`skills.v5` and `policy.json` to another host as `box:reader`. Try asking
the host to `standardize workloads` for a different share of exact prompts.
The [portable receipt guide](../../docs/guides/receipt-bundle.md) explains
what stays in a redacted bundle. The saved queries are public examples.

| Pin       | Value                                                                     |
| --------- | ------------------------------------------------------------------------- |
| sha256    | `b28ee3c0327fae5915973df01f878a2cfdc2474a12d48948cf61893686b6271d`        |
| stateRoot | `sha256-bd7457dc43037268f6ab666304700f9c027a9dae071ebd878bfc638db0d72ee3` |
