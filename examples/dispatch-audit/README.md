# Which dispatch plan should an agent release?

Two receipts from the same pinned image pass Knolo verification. One
retrieves the dispatch sheet, the other a fuel survey. Applying the survey
rounding rule reverses the order of the two feasible plans. This example
checks the cited data first, then independently checks the route.

The [source sheet](release.md) is synthetic. The sheet, V5 image, two
caller-redacted receipts and code are licensed under Apache-2.0.

## Run the example

Use Node 20 or newer and a built Knolo workspace. From this directory, run

```sh
node example.mjs
node --test audit.test.mjs
```

`example.mjs` also accepts one JSON argument, an array of routes. Each
route lists one-based stop IDs with both depot visits implicit. A plan
that fails the release check exits with a nonzero status.

| Argument | Round only the fleet total | Round each leg | Result |
| --- | ---: | ---: | --- |
| `[[1,5],[4,2,7],[3,6]]` | 53 | 51 | Optimal. Loads are 7, 8 and 8. |
| `[[1,5],[2,4,6],[3,7]]` | 52 | 52 | One unit longer. |
| `[[1,5,6],[2,4],[3,7]]` | 45 | 44 | Van 1 needs 10 crates of capacity. It has 9. |

The first plan costs (6 + 2 + 8) + (7 + 2 + 4 + 3) + (4 + 9 + 6).
The exact reference in [audit.mjs](audit.mjs) computes the least round
trip for each feasible subset, then covers the stops using at most three
trips. It is limited to ten stops. A second implementation in the tests
enumerates all 171 feasible schedules for this sheet, treating route
reversals and van permutations as equivalent. Both find 51.

## Replay the evidence

```sh
node ../../packages/cli/bin/knolo.mjs receipt verify proof/seabird.receipt.json --pack proof/files.v5
node ../../packages/cli/bin/knolo.mjs receipt cite proof/seabird.receipt.json --pack proof/files.v5
node ../../packages/cli/bin/knolo.mjs receipt verify proof/survey.receipt.json --pack proof/files.v5
```

The checked-in bundles came from `knolo_search` over stdio with the
`files` mount, using `limit: 2` and the queries `seabird` and `survey`.
Both returned one hit. The dispatch check requires the expected pin,
principal, query, single authorized object and complete byte range. It
reads the JSON inside those bytes. A receipt establishes the integrity
of the retrieval. The route cost and feasibility need their own checks.

| Output field | Value |
| --- | --- |
| Image SHA-256 | `f376a1ce71b77854736eacccda1ba681bdb0066cd6f9f0612d6c570b09fccfc8` |
| State root | `sha256-a0e107a1cb5006e7b497a487d693d64b086c5fcf65944cb5be081a375ec68ffb` |
| Verify, both receipts | `ok=true`, `decision=allow`, `principal=box:reader`, `redactedCaller=true`, `integrity=record-and-replay` |
| Seabird receipt | `qr_d6535367aeb241b083a30cc7` |
| Cite, version | `knolo-verified-answer-v1` |
| Cite, Seabird bundle SHA-256 | `sha256-fc9d07853c227a99934311fab740205a19d35134ca2e45a515eabbf9fd7135e4` |

## Make a fresh receipt

```sh
node rebuild.mjs .knolo-v5
```

Use a fresh directory. The script stages only `release.md` with LF
endings, builds the image with `@knolo/box`, checks both pins and queries
the service mounted by `@knolo/mcp`. Use the printed ID in place of
`RECEIPT_ID` below. A new query has its own receipt ID and bundle digest.
The image bytes stay the same.

```sh
node ../../packages/cli/bin/knolo.mjs receipt export RECEIPT_ID --config .knolo-v5/knolo-mcp-shared.json --out .knolo-v5/fresh.json --redact
node ../../packages/cli/bin/knolo.mjs receipt verify .knolo-v5/fresh.json --pack .knolo-v5/files.v5
node ../../packages/cli/bin/knolo.mjs receipt cite .knolo-v5/fresh.json --pack .knolo-v5/files.v5
```

Keep the generated config and audit directory local. See the
[portable bundle guide](../../docs/guides/receipt-bundle.md) for the
fields retained by caller redaction.
