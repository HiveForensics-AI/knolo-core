# Keep a selected citation across a handbook update with FlowGram

A reviewer chose **蓝纸** (blue paper) from one of two matching instructions.
After a handbook update, both the old and new search previews say only
`Crate label:`. The rest of the new instruction could say **黄纸** (yellow
paper). Should a workflow carry that selection over to the new image?

[review.mjs](review.mjs) runs a local [FlowGram](https://github.com/bytedance/flowgram.ai)
Start → Condition → End graph. The host reads the saved byte range from the
previous pin, searches the candidate with a limit of two and replays its
Knolo receipt. FlowGram checks the match mode and count before comparing the
selected object ID with the candidate ID. Every port returns the receipt ID
through End. The host uses the selected port from the task report.

| Action    | Meaning                                                                                                                                                                   |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `carry`   | One `all` hit has the same [object ID](../../spec/KIP-0002-event-ledger.md). The host reads the same UTF-8 byte range at the candidate root and returns the new citation. |
| `changed` | One `all` hit has another ID. Even metadata changes can cause this. Inspect the replacement.                                                                              |
| `review`  | No hit, a partial or OR match, or multiple hits. Ask a reviewer to select a passage.                                                                                      |

Only `carry` supplies a citation. A stale pin, denied read, clipped selection,
receipt failure or workflow failure rejects the call. The receipt covers the
candidate search. The host is responsible for the original selection and any
editorial decision.

## Run locally

From the repository root with Node.js 20.20.2 or 24.18.0 and npm, run the
following commands. Skip the first two if both workspaces are already built.

```sh
npm ci
npm run build --workspace @knolo/core --workspace @knolo/tools
npm install --prefix examples/flowgram --no-save --no-package-lock --ignore-scripts @flowgram.ai/runtime-js@1.0.16
node --test examples/flowgram/smoke.test.mjs
```

The [smoke tests](smoke.test.mjs) create two temporary V5 images and run the
JavaScript runtime in process. They need no model, server or API key. The
first case carries the selected bytes after an unrelated edit. The second
changes the paper color outside the 12-byte preview and returns `changed`.
The concurrency case checks that each task returns its own receipt.

## Use in a host

Supply a [KnoloOpenClawService](../../packages/knolo-tools/README.md) with
pinned mounts named `previous` and `candidate`, a trusted caller, and a saved
`{ imageId, stateRoot, objectId, start, end }` from `previous`. Use byte offsets
with an exclusive end. Set `maxHits` to at least two and allow the whole
selection to fit in `maxExcerptBytes`.

```js
import { reviewCitation } from './review.mjs';

const result = await reviewCitation(service, caller, saved, 'crate label');
if (result.action === 'carry') {
  const passage = await service.get(result.citation, caller);
  console.log(passage.content);
}
```

FlowGram 1.0.16 logs task inputs and outputs. The graph receives object IDs,
the receipt ID, hit count and match mode only. Keep the host logs and Knolo
audit directory local. The audit record contains the query.
