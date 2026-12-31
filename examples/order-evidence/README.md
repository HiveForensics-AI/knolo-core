# Does sending two drafts at a time help everyone?

Four people each request four alternatives. Each needs two to compare.
Should a dispatcher change the send order from `ABCD` four times to
`AABBCCDD` twice? At four slots, the median gain was **324 ms** for the
average caller. The last caller saw an **11 ms loss**. An agent could cite
a valid receipt for the first number and still make the wrong promise
that everyone will finish sooner.

## Try it

From a built checkout (Node 20+, `npm ci` and `npm run build`), run

```sh
node examples/order-evidence/run.mjs
```

This offline check rebuilds six cards from [144 paired measurements](waits.csv),
exports the files scope only, compares the image byte for byte and mounts
the rebuild over stdio. Six exact searches each return one hit. The CLI
exports a redacted receipt per query, verifies it against the **checked-in**
image and cites it. The application then checks the returned bytes against
the requested conditions and recomputes the answer. Try `--keep` to inspect
the temporary output. The local export report includes its output path.
Share just the image, pin, receipts and license.

To verify the included example without a rebuild, use the CLI alone.

```sh
e=examples/order-evidence
node packages/cli/bin/knolo.mjs receipt verify "$e/4-average.json" --pack "$e/files.v5"
node packages/cli/bin/knolo.mjs receipt cite "$e/4-average.json" --pack "$e/files.v5"
```

See [pack sharing](../../docs/guides/pack-share-mount.md),
[receipt bundles](../../docs/guides/receipt-bundle.md) and
[verified answers](../../docs/guides/verified-answer.md) for the general workflow.

## What an agent can say

The local rule for this example requires at least 100 ms saved in **all
12 blocks** before recommending a change. Positive favors sending pairs.
Each cell gives the median paired saving in ms and the number of blocks
meeting that threshold.

| Live sequence cap | Average of four waits | Last of four waits |
| ----------------: | --------------------: | -----------------: |
|                 4 |   **+324.30 (12/12)** |      −11.29 (1/12) |
|                16 |          −6.76 (0/12) |      −10.30 (0/12) |
|    1024 (default) |         +18.07 (0/12) |      +13.88 (0/12) |

Only recommend pairs for the four-slot average in this capture. [The test](run.mjs)
rejects a valid receipt for a different metric or cap and a false saving of
706 ms with the right receipt. Verification establishes integrity and query
replay. It cannot validate the underlying measurements or the recommendation.

## Recompute

These are our [published measurements](https://github.com/yonabeya/lamport/tree/036c8b15239c81cf439d076cef75b1a65f5c5914/experiments/metal_choices/order)
on one Apple M5 Ultra running vLLM with Qwen3-0.6B-Base. Each wave submits
16 separate requests at 4 ms target spacing, 128 input and 64 output tokens.
The CSV keeps only release-relative microseconds to the second completed
choice for callers A–D under each policy. No prompts, generated text, weights
or private mounts. With that optional snapshot, compare
`node examples/order-evidence/extract.mjs /path/to/order` on stdout to the CSV.

[score.mjs](score.mjs) takes the mean or maximum **within each wave**,
subtracts pair from single, averages four matched repetitions per launch
and takes the median across 12 launches per cap. Cards store integer sums
scaled by four. Divide by 16,000 to recover the block gain in ms.
These are descriptive comparisons on one host. The all-block gate is a
policy for this example.

The [Apache-2.0 license](../../LICENSE) covers the code, derived data,
cards, image and sample receipt in this directory.

## Portable proof

[Pack](files.v5) · [Pin](pin.json) · [Redacted bundle](4-average.json)

Output for `"Second draft, 4 slots, the average caller"` with CLI 6.2.11,
Box 0.1.2, MCP 0.2.4 and Core 6.2.4. A fresh export has its own ID,
timestamp, duration and bundle digest. The image pin stays fixed.

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_c2f377ecf2e14768be9a2267",
  "byteSha256": "0ce68e3a0a9de09d4ac48e5da04421fc32bf485e7af7319c95bbd15aba8f92cc",
  "stateRoot": "sha256-808288aa08568444edb3b796440771522f73a0cb73ea7006649c15b8dcd5500f",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-fc72f01f66b1a507f32b46ae1904e664163e280901cec2e98a20c5cac2d7a4aa",
  "pack": {
    "byteSha256": "0ce68e3a0a9de09d4ac48e5da04421fc32bf485e7af7319c95bbd15aba8f92cc",
    "stateRoot": "sha256-808288aa08568444edb3b796440771522f73a0cb73ea7006649c15b8dcd5500f"
  }
}
```
