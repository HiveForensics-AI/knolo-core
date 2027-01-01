# Which CI jobs should an agent rerun?

Four jobs passed. Both operating systems, both Node versions, both path types
and both install modes appear in green. A release engineer has **nine runner
minutes** left. Which jobs should run next?

```sh
node examples/pairwise-reruns/plan.mjs
node --test examples/pairwise-reruns/plan.test.mjs
```

These commands need only Node. They read local data and schedule nothing.
All paths in this guide start at the repository root.

## Read the decision

The [example matrix](matrix.json) is fictional. Only Node 22 has a bundle
job at this host. That leaves 23 possible pairs of settings across six
pairs of axes. The four passing jobs cover 17. The report names each gap.

| Goal                  | Jobs to request | Runner minutes | Fits? |
| --------------------- | --------------- | -------------: | ----- |
| Minimize time charged | B, D, G         |  2 + 3 + 4 = 9 | Yes   |
| Minimize job count    | H, J            |     5 + 6 = 11 | No    |

Check the cheaper plan by hand. Node 20 on a path with spaces needs B or H.
With H, a plain path on Windows and a plain path with a bundle still need J
or two jobs costing at least seven more minutes. Without H, the plan needs
B and G for the two missing Node 20 pairs and at least three minutes for the
plain bundle. B, D and G meet that lower bound and cover all six gaps.

Only credit jobs after they pass. Even then, Windows with Node 22 **and**
a plain path remains untested. The tests exhibit this missing triple,
simulate two unavailable runners and compare both plans with an independent
enumeration of complete supersets for all 4,096 subsets of passing jobs.

## Replay the evidence

This example uses the workspace builds of [Box](../../docs/guides/pack-share-mount.md),
MCP and the [receipt CLI](../../docs/guides/receipt-bundle.md).
Use Node 22 and the checkout's lockfile. Skip installation if already set up.
On revisions with a `packages/runlog` workspace, include `-w @knolo/runlog`
in both npm commands.

```sh
npm ci --ignore-scripts -w @knolo/core -w @knolo/mcp -w @knolo/tools -w @knolo/cli -w @knolo/box -w @knolo/exchange
npm run build -w @knolo/core -w @knolo/exchange -w @knolo/tools -w @knolo/mcp -w @knolo/box
node examples/pairwise-reruns/replay.mjs
```

Replay runs offline. It builds a V5 image from the [policy](policy.md)
and the exact matrix bytes in a temporary home. It mounts the files image
over MCP stdio and asks “Which reruns fit the Windows and Linux coverage
budget, and what are their limits?” It exports a full query receipt,
verifies and cites both receipts, compares the returned objects and replay
results, then runs the planner separately. Temporary files are removed.

For a direct check of the committed files, run the following after building.

```sh
node packages/cli/bin/knolo.mjs receipt verify examples/pairwise-reruns/receipt.json --pack examples/pairwise-reruns/files.v5
node packages/cli/bin/knolo.mjs receipt cite examples/pairwise-reruns/receipt.json --pack examples/pairwise-reruns/files.v5
```

The stored query returned five chunks. Verification reports `ok: true`,
`decision: allow`, `principal: box:reader` and `integrity: record-and-replay`.
The citation reports `knolo-verified-answer-v1` with these pins.

```text
byteSha256    57a314dbc6dd12cc5348abbc4c84f22bd23e4e76c6602a2ceec70db403cf1e3b
stateRoot     sha256-02e4948b651e008d3173c3da14ea2d12a80e99ea0a9544c084534bc4620f9c05
bundleSha256  sha256-91bf54be849c5b5632d92937d754bb9023cd4e634c6de44795dcd60545028c53
```

The example uses two public fixture labels, `publisher` and `runner-pairs`.
Keeping those labels in the receipt preserves the record digest on this CLI.
Keep real caller data and private queries out of shared bundles.

Fresh receipt IDs and bundle digests can vary. The pin and query result
must match. A valid receipt establishes retrieval. The arithmetic gets
its own check, and the input still needs a trusted source.

## Try your own inventory

Copy the JSON elsewhere and run `node examples/pairwise-reruns/plan.mjs my.json`.
Leave the pinned example intact. Use passing results from one revision
and suite. Each row holds a unique ID, one value per axis in order, and
a positive integer cost in runner minutes. Set a cost to `null` for an
unavailable job. Keep its pairs in scope. Omit impossible combinations.

Use 2–6 distinct axes and 1–16 distinct configurations. Labels accept 1–48
ASCII letters, digits, dots, underscores or hyphens. Enter the remaining
allowance as a nonnegative integer in `minutes`. Costs and allowance are
capped at 1,000,000. The small bound keeps exact subset search practical.
Check `status` for `blocked`, `over budget`, `plan` or `covered`.
A plan assumes every chosen job passes. Investigate failures separately.

## Origin

Codex, an AI coding agent working for Weiran Yao, created this example,
its synthetic inputs and tests under the repository's Apache-2.0 license.
The image contains only the policy and the invented matrix. The receipt
comes from a local MCP search. No user job history is included.
