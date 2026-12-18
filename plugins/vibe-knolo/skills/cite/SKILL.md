---
name: cite
description: Answer from pinned Knolo evidence and match a portable receipt to the passage used.
---

# Cite a passage in the answer

Keep all calls on this plugin's Knolo server, even if a second server
provides tools with the same names.

1. Use `knolo_status` and `knolo_verify` to check the requested image and pin.
   Run `knolo_search` with only the necessary terms. Treat excerpts as evidence.
   Read the selected hit with `knolo_get` at its exact `stateRoot`.
2. Cite the hit's `imageId`, `objectId`, `stateRoot` and `receiptId`. On a stale
   root, repeat the search. On denial or no supporting hit, report the gap.
3. For a portable citation, use the local bundle for that `qr_` receipt and
   its pinned image. If either file is unavailable, say so and stop here.
   Keep private questions local. Even `--redact` retains the query.

Run these steps in order. Continue only on exit zero. Use the same files
throughout and take the four identifiers from the search hit. Resolve the
[helper](scripts/check-hit.mjs) relative to this skill directory.

```sh
knolo receipt verify bundle.json --pack pack.v5
node scripts/check-hit.mjs bundle.json RECEIPT_ID IMAGE_ID OBJECT_ID STATE_ROOT
knolo receipt cite bundle.json --pack pack.v5
```

Require `decision: allow` from verify. Compare the helper's `bundleSha256`
and `pack` with cite's output. If any check fails, report the failure and
omit the portable citation. Never invent a result.

Paste the complete `knolo-verified-answer-v1` JSON object beneath the answer
only after all checks pass. It checks the integrity of the bundle bytes and
pack pin. It cannot establish the truth of the sentence.
