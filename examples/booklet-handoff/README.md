# Which page goes on the back of this booklet?

A ten-page zine and a ten-page class packet both need three folded sheets.
The zine must show page 10 on the outside. The packet needs two empty note
pages after page 10. Either layout contains every source page exactly once.

This [handbook](handbook.md) gives a production assistant two padding rules,
a method for laying out the sheets and a way to check a folded copy. The
example asks a local MCP server for each rule, cites the answer, and checks
the resulting sheet plan independently. No model or registry is needed.

## Check the saved evidence

The [image](verification/skills.v5), [policy](verification/policy.json),
[pin](verification/pin.json), two redacted query receipts and [recorded
verify and cite output](verification/checks.json) are ready to move together.
The image has four chunks. Its pin is

```text
sha256     f2f9ea5112309ea23398c196f12dfad39847efb22cc260ffe906410c3a569574
stateRoot  sha256-b6710913bba9b9870c19742a78ef24fe48c7669395290ff1de9e9de069c2dfda
```

With the workspace built, run these from the repository root. The same
receipt commands work with the published `knolo` CLI 6.2.11 in place of
`node packages/cli/bin/knolo.mjs`.

```sh
dir=examples/booklet-handoff/verification
for job in zine packet
do
  node packages/cli/bin/knolo.mjs receipt verify "$dir/$job.receipt.json" --pack "$dir/skills.v5"
  node packages/cli/bin/knolo.mjs receipt cite "$dir/$job.receipt.json" --pack "$dir/skills.v5"
done
```

## Run the handoff

For a fresh checkout, follow the [workspace setup](../../CONTRIBUTING.md).
After dependencies are installed, the build and tests run offline.

```sh
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node --test examples/booklet-handoff/layout.test.mjs
node examples/booklet-handoff/demo.mjs
```

The demo uses separate temporary homes for the publisher and the printer.
It stages just the handbook, runs Box build and export, checks the rebuilt
bytes against the saved image, and mounts the copy with `knolo mount add`.
It talks to `@knolo/mcp` over stdio using `knolo_search` and `knolo_get`.
Pass a **new** directory as the sole argument to `demo.mjs` to keep the image,
policy and two fresh redacted bundles.

The query `padding rule` returns both choices. Requesting two hits exposes
that ambiguity. A reviewer needs to ask which page belongs on the outside.
The two specific queries each return one rule.

| Query | Reading slots 9 through 12 | Outside face, left to right |
| --- | --- | --- |
| `fixed outside back cover` | 9, blank, blank, 10 | 10, 1 |
| `trailing blanks reader packet` | 9, 10, blank, blank | blank, 1 |

The demo checks the object ID and pin, exports each new receipt and replays
both fresh and saved bundles. New receipt IDs, times and bundle hashes can
differ. The image pin remains stable. Public queries remain in the receipts
after caller redaction.

A receipt attests to the query result and authorization decision. Both
receipts verify with `record-and-replay` and `allow`. Applying the packet
layout to the zine still fails the independent fold check at reading slot
10. The print plan itself is outside the receipt.

## Scope and license

The [layout module](layout.mjs) accepts 4–64 source pages in one nested
booklet. It supports left and right binding. It marks filler panels with
`null`. It does not render a PDF, set printer rotation, compensate for
paper thickness or handle separate cover stock. Proof a physical copy
before printing a run.

The handbook, example code and generated example materials are
[Apache-2.0](../../LICENSE). See the [pack sharing](../../docs/guides/pack-share-mount.md),
[portable receipt](../../docs/guides/receipt-bundle.md) and
[verified answer](../../docs/guides/verified-answer.md) guides for the
underlying workflow.
