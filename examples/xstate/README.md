# Review a Knolo citation in XState

A support agent asks about annual refunds and opens a review card. Then the
agent edits the question. A click on the old card can arrive after the new
results, even when both searches found the same paragraph.

[review.mjs](./review.mjs) uses one XState v5 actor per conversation. Each
card carries the receipt ID issued for that particular search. Approving a
card replays its receipt and reads the reviewed range again as the current
caller. Only the `cited` state exposes a citation for the answer.

## Try it offline

Run from the repository root with Node 26 and npm. The example has its
own lockfile for XState.

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm ci --prefix examples/xstate --ignore-scripts
npm --prefix examples/xstate run smoke
```

Only installation needs network access. The six tests use the
[pinned Glama image](../glama/README.md) and a fresh temporary audit
directory. They need no model, API key or personal files.

## Connect a review card

Supply a configured [Knolo service](../../packages/knolo-tools/README.md),
caller and image ID from the host. Keep the actor and its snapshots private
to that conversation. Queries, excerpts and local audit records can contain
sensitive text.

```js
import { createActor } from 'xstate';
import { citationReview } from './review.mjs';

const actor = createActor(citationReview(service, caller, imageId)).start();
actor.subscribe(({ value, context }) => {
  clearCardAndCitation();
  if (value === 'review') {
    const { receiptId, excerpt } = context.preview;
    showCard(context.query, excerpt, () =>
      actor.send({ type: 'APPROVE', receiptId })
    );
  }
  if (value === 'cited') showCitation(context.citation);
});
actor.send({ type: 'ASK', query: 'enterprise refunds' });
```

The three display functions belong to the host. Capture the ID when drawing
the card. Looking it up at click time would approve whichever result is
current. Restrict approval to the reviewer's UI. Send `CLEAR` to dismiss
the card and stop the actor when the conversation ends.

- `ASK` replaces work in progress. XState drops late results. The abort
  signal also reaches Knolo's queued audit write check. Existing records
  remain in the audit directory.
- The example asks for one hit on one image. A partial match, explicit
  `OR` match or miss leads to `abstained`. Even an `all` match only covers
  the search terms. The reviewer decides whether the text answers the question.
- A broken receipt or denied read leads to `failed` and clears the preview.
  A new `ASK` can start another review.
