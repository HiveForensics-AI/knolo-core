---
name: knolo-delta
description: Compare byte coverage in two local Knolo search receipts after the host has verified and projected them.
metadata:
  sparkaceharness-executor: operations.json
  sparkaceharness-route-words: '检索覆盖 回执差异'
  sparkaceharness-route-english-words: 'knolo'
---

Use `op_knolo_delta` with `source` set to `spans.json` and `report` to
`delta.json`. Only use the projection prepared by the host in this turn's
isolated working directory. Leave the raw receipts and image with the host.

Report kept, removed and added bytes in the excerpts. If the host supplied
a required range, check the output file for `missingRequired`. A positive
count means the new response omitted part or all of that passage. A change in returned
bytes alone says nothing about answer quality. Leave verification and
citations to the host.
