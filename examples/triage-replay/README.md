# Replay a support queue before switching query engines

A ticket import can omit the owner field or supply an explicit null. Only one
of those means the ticket is available. If the engine treats them alike,
`LIMIT 1` can dispatch the wrong task.

This [Apache-2.0](../../LICENSE) pack contains three synthetic cases. Each
Markdown file carries the input rows, an [EQL query](../../spec/KIP-0007-eql-v1.md)
and the expected ordered result. No model, account or live ticket data is needed.

| Search | Expected result | Regression caught |
| --- | --- | --- |
| [intake](cases/intake.md) | C | A lacks an owner key. B has boolean `true` instead of integer `1`. |
| [escalation](cases/escalation.md) | overdue, recent | A missing wait time takes a slot in a descending sort. |
| [handoff](cases/handoff.md) | invoice joined to Sam | Team codes use different case on the two sides of the join. |

## Run from the repository root

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
npm run build --workspace @knolo/exchange
node examples/triage-replay/replay.mjs
```

The replay runs offline. It rebuilds just `cases/` with Knolo Box in a
temporary directory, checks the export byte for byte against [files.v5](files.v5)
and starts the MCP server over stdio. It reads each `knolo_search` hit back
with `knolo_get` at the same state root and byte range. The saved intake
receipt must cover that hit and must reject the other two hits.

The script computes each decision directly in JavaScript, then builds a
small V5 image and runs EQL on the same input. The queue rules, the answer
in the Markdown and the query output must all agree. Each input is
`[kind, label, metadata]`. Each output row names a source object followed
by any [joined objects](../../spec/KIP-0018-bounded-eql-joins-ordering-v1.md).

## Would another SDK dispatch the same tasks?

`--vectors` writes the same images (base64), queries, expected rows and
reference roots to stdout. This optional Python comparison shows which
decisions to hold for review before switching engines.

```sh
node examples/triage-replay/replay.mjs --vectors | PYTHONPATH=packages/core-python/src python3 -c '
import base64, json, sys
from knolo import mount_knowledge_image_v5, query_knowledge_image_v5

for name, case in json.load(sys.stdin).items():
    image = mount_knowledge_image_v5(base64.b64decode(case["image"]))
    labels = {o.id: o.bytes.decode() for o in image.objects}
    result = query_knowledge_image_v5(image, case["query"])
    rows = [[labels[i] for i in (h.object_id, *h.joined_object_ids)] for h in result.hits]
    roots = (result.plan_root, result.result_root)
    same = rows == case["expected"] and roots == (case["planRoot"], case["resultRoot"])
    print(name, "match" if same else "hold", rows, "expected", case["expected"])
'
```

At `978831c6` the Python reader returns A for intake. The hit count is
still one, but the desk would assign the wrong task. In a separate run,
`@knolo/core` 6.2.4 put `unknown` first in escalation and returned no
handoff. Version 6.2.8 produces the rows in the table.

## Check the saved intake receipt

```sh
cd examples/triage-replay
node ../../packages/cli/bin/knolo.mjs receipt verify intake.receipt.json --pack files.v5
node ../../packages/cli/bin/knolo.mjs receipt cite intake.receipt.json --pack files.v5
```

The saved [redacted receipt](intake.receipt.json) came from Box 0.1.2,
MCP 0.2.4 and CLI 6.2.11. The replay also exports and checks a fresh
receipt. Each run gets its own receipt ID.

```text
verify  ok=true  decision=allow  integrity=record-and-replay  redactedCaller=true
        receiptId=qr_659008eef9fc47ed8836f6f8
cite    version=knolo-verified-answer-v1
        bundleSha256=sha256-85d01f583a1c46d02b373f5a7c55222cdea7a9a2918b73521ee454ced26edf84
pack    byteSha256=6c2d32cff0edc08b761281e352cfd576e29c19285d38028497ed2d4e10169ae9
        stateRoot=sha256-4252c35e06ba157be1cafb200de46586409a83ca5605cd099618d34ed0948866
```

The [receipt](../../docs/guides/receipt-bundle.md) checks retrieval of the
intake case. The separate EQL assertion checks that the selected task is C.
Neither certifies a real queue's dispatch policy.
