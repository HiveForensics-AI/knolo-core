# Ax · a real quotation for the wrong plan

An annual customer asks about refunds. An agent picks **14 days**. That line
really is in the retrieved policy, and the receipt verifies. It belongs to
the monthly plan. Can the host catch that without retrieving a second time?

This example pairs an [Ax generator](https://axllm.dev/typescript/api/reference/classaxgen/)
with the local Knolo tools service. An Ax assertion checks the line label,
the complete text and a literal qualifier supplied by the application.
Ax gets a chance to correct its answer against the same evidence. Only the
host attaches the receipt ID, image root, object ID and byte offsets.

## Run offline after installation

From the repository root with Node 20, 22 or 24 and npm, install and build once.

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm ci --prefix examples/ax --ignore-scripts
```

Then run either command without credentials, a model endpoint or a network.

```sh
node examples/ax/demo.mjs
node --test examples/ax/smoke.test.mjs
```

The demo uses the real Ax parser, assertion and retry loop. Only the provider
responses are scripted with `AxMockAIService`. Expect two attempts, one
search and the line **Annual enterprise refunds are available within 30 days.**
The answer points at bytes `[11, 66)` in the [refunds object](../glama/docs/refunds.md).
The receipt ID varies. The demo removes its temporary audit directory on exit.
The tests also use the unmodified Knolo CLI in a separate process to export
the caller-redacted receipt, replay it and check the selected range against
the original file. Redaction leaves the query text in the bundle.

## Reuse in an Ax host

[lookup.mjs](lookup.mjs) accepts a configured `KnoloOpenClawService` and
an Ax AI service. The host owns the caller identity, mounted image, search
terms and required phrases. See [demo.mjs](demo.mjs) for the pinned local
mount and caller setup. Use a persistent audit directory for later replay.

```js
import { makeLookup } from './lookup.mjs';

const lookup = makeLookup({ service, caller, imageId: 'support' });
const answer = await lookup(ai, {
  question: 'What is the annual enterprise refund window?',
  query: 'annual enterprise refunds',
  required: ['Annual enterprise'],
});

if (answer.status === 'quoted') {
  const { receiptId, ...range } = answer.evidence;
  await service.verifyReceipt(receiptId);
  const passage = await service.get(range, caller);
  if (passage.content !== answer.quote) throw Error('Passage changed');
}
```

Use an AI service approved to see the question, constraints and candidate
lines. An external provider would receive that text. The example does not
put audit paths, caller IDs or receipt metadata into the model input.

| Condition | Host behavior |
| --- | --- |
| No hits, partial match, explicit OR, or no complete line | Abstain before invoking Ax |
| Model returns NONE for both fields | Abstain with the search receipt ID |
| Wrong label, altered quote or missing required phrase | Ax can retry. Exhaustion rejects the call |
| Access denied, read mismatch or failed receipt replay | Reject the call without releasing an answer |
| Accepted line | Return the original text and its half-open UTF-8 byte range |

This adapter is for newline-terminated records with one fact per line.
It ignores headings, blank lines and any unterminated tail, even at end of
file. It checks up to four hits on one mount. Qualifiers are case-sensitive
substrings. A receipt checks retrieval integrity. Literal matching cannot
establish semantic relevance or truth. Keep that distinction when selecting
qualifiers, especially for negations or similarly named plans.
