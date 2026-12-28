# Where did the extra 140 ms go?

A checkout team shaved 90 ms off the sum of its request times. The last response still arrived 140 ms later. Can an agent find the request that explains the difference and give a reviewer a replayable citation?

![The quote request starts 60 ms later and lasts 80 ms longer. Other requests finish at or before their old times.](waterfall.svg)

**The quote (R3) finished last in both captures.** It started 60 ms later, then spent 80 ms longer waiting for a response. Its other phases took the same total time. The trace alone can't tell us why it started later, how long the server spent computing, or when the page painted.

| Milliseconds from two synthetic captures |  Before |   After |
| ---------------------------------------- | ------: | ------: |
| Sum of request durations                 |     700 |     610 |
| Extra time counted by summing overlaps   |     360 |     190 |
| At least one request in flight           |     340 |     420 |
| Time with no request in flight           |      20 |      80 |
| Page start to last response              | **360** | **500** |

[The sweep](waterfall.mjs) sorts requests by start and counts only the part extending past the furthest finish. Three simultaneous requests count once toward elapsed time. It uses each entry's total duration directly because [HAR 1.2](https://github.com/ahmadnassri/har-spec/blob/master/versions/1.2.md#timings) already includes TLS inside connection time.

## Replay the answer offline

Use Node 20 and npm at the repository root. Install dependencies once.

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/box --workspace @knolo/mcp --workspace @knolo/exchange
node --test examples/har-waterfall/waterfall.test.mjs
node examples/har-waterfall/replay.mjs
```

[Replay](replay.mjs) builds six notes from [the fixture](sample.mjs) with Knolo Box, exports a public image and mounts the pin as a second agent through the in-memory MCP transport. It asks `knolo_search` for `quote waiting` with one result. It checks the excerpt for R3 and the three deltas before it exports a caller-redacted receipt.

The script verifies and cites the new receipt, compares the rebuilt bytes with [waterfall.v5](waterfall.v5), and checks that the stored query result matches the fresh run. Receipt IDs and timestamps can differ. To save a fresh pair, pass a **new** directory as the sole argument to `replay.mjs`. The fixture is the only input to the pack builder.

## Compare two of your own captures

This local chart needs only Node. Pass one single-page HAR file per capture in before/after order.

```sh
node examples/har-waterfall/chart.mjs before.har after.har > comparison.svg
```

The chart labels requests by position in the first capture. It omits URLs, headers, cookies and bodies. Only the built-in example gets descriptive names. Keep raw HAR files private. Timing patterns and request counts can also be identifying.

Use matched sets of up to 5,000 HTTP(S) GETs per file, 16 MiB each, with page references, zoned timestamps at millisecond precision or coarser, and nonnegative `time` and `timings.wait`. Match keys use origin and path. Query strings and fragments are ignored, so use this only when they don't change the resource. Ambiguous, missing or extra routes fail the comparison. Run without filenames to reproduce the diagram above.

## Check the saved receipt and pin

From this directory, using the workspace CLI or the published `@knolo/cli@6.2.11` package, run these two checks.

```sh
node ../../packages/cli/bin/knolo.mjs receipt verify search.receipt.json --pack waterfall.v5
node ../../packages/cli/bin/knolo.mjs receipt cite search.receipt.json --pack waterfall.v5
```

The [redacted receipt](search.receipt.json) gave this verification result.

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_a5a9368a8b7e48a59c005212",
  "byteSha256": "988542b46ed6ad3fa959e37fae505f645d7a028c1a927c5a9c930eff9957a907",
  "stateRoot": "sha256-0269d74efde3dee50f7734bea17266c4ee564432d796a3c33d562e94fe08b10d",
  "principal": "box:reader",
  "redactedCaller": true,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

The portable citation binds the bundle and image. A reviewer can check integrity and replay the query. The tests check the timing arithmetic independently.

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-1a62a29bb738ed147f9a94408f2443230d403ad662c1916f6d0b930ef464d9f0",
  "pack": {
    "byteSha256": "988542b46ed6ad3fa959e37fae505f645d7a028c1a927c5a9c930eff9957a907",
    "stateRoot": "sha256-0269d74efde3dee50f7734bea17266c4ee564432d796a3c33d562e94fe08b10d"
  }
}
```

Changing the saved query to `checkout waiting` in a copy of the receipt made verification exit 1 with `Receipt bundle query text does not match its plan.`

## License

The code, original synthetic HAR fields, diagram, Knowledge Image and receipt are [Apache-2.0](../../LICENSE). The example contains no captured sessions.
