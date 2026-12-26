# Node file I/O triage

A file indexer is busy after one edit. Should you investigate the watcher,
the rebuild or the cleanup queue? This local example turns operation counts
into searches of four short field notes. It can report several leads in one
run. The file keys, contents, errors and counts stay out of the queries.

| Observation                                             | First check                                                     |
| ------------------------------------------------------- | --------------------------------------------------------------- |
| Repeated EMFILE while idle                              | [Look for a rescan triggered by a failed watch](notes/watch.md) |
| More successful reads than distinct input keys          | [Compare the discovery and publication passes](notes/reads.md)  |
| More pending metadata calls than the local budget       | [Measure dispatch and settlement](notes/burst.md)               |
| The previous attempt still has pending calls at handoff | [Drain the other calls before retrying](notes/retry.md)         |

## Run locally

From the repository root after `npm install` and `npm run build`, run

```sh
node examples/node-io-triage/smoke.mjs
```

The smoke test builds a files-only image with Box in a temporary directory,
exports it and compares the bytes with [the saved image](proof/files.v5).
It mounts the export with `knolo mount add` and connects an in-memory MCP
client to `@knolo/mcp`. Each flagged case checks the first search hit with
`knolo_get` at the returned state root. The CLI exports the query receipt
with caller redaction, verifies it and generates a citation. The test
needs no network, model, user config or change to OS limits.

[The cases](cases.mjs) use temporary files, simulated watcher errors and a
promise held across a failed lookup. Two reads of one input and three
simultaneous requests against a budget of two give two independent leads.
Draining the failed batch before handoff removes the retry signal. A failed
read followed by one success does not count as duplicate work.

## Instrument a small workload

Try this in a `.mjs` file beside [observe.mjs](observe.mjs). It prints the
question for a repeat read. In your app, start a fresh observer for each
attempt and use the same opaque key for the same input.

```js
import { readFile, stat } from 'node:fs/promises';
import { observe } from './observe.mjs';

const probe = observe(8); // in-flight stat budget for this operation
const file = new URL('./notes/reads.md', import.meta.url);
const read = () => readFile(file);
await probe.stat(() => stat(file));
await probe.read(1, read);
await probe.read(1, read);
console.log(probe.report().questions);
```

For watches, call `probe.watchError(error.code)` on each failed attachment
within one idle interval. For a retry, call `probe.retryStarting()` on the
previous attempt just before the next starts.

Only pass the fixed strings in `questions` to `knolo_search`. Each lookup
still reveals a symptom. Treat the receipt accordingly. Each observer keeps
one key per distinct successful read, so bound the observation period and
discard the observer afterwards. These signals suggest what to measure
next. Aliases, intentional rechecks and overlapping jobs need context.

## Replay the saved example

The original notes, code and image are licensed under Apache-2.0.
The image has four chunks and uses the [Box reader policy](proof/policy.json).

- SHA-256 `200c23d5eba527975cb76a8a8a72d607f8c5c106f0da79b955610ffb7fac73a2`
- stateRoot `sha256-4f19c3bc04373aae801536aacdd4fabe97ad1dca58e5acb1aacddc415c52a22d`

```sh
p=examples/node-io-triage/proof
node packages/cli/bin/knolo.mjs receipt verify "$p/retry.receipt.json" --pack "$p/files.v5"
node packages/cli/bin/knolo.mjs receipt cite "$p/retry.receipt.json" --pack "$p/files.v5"
```

For [the saved query](proof/retry.receipt.json), [verify](proof/retry.verify.json)
returns `ok: true`, `decision: allow` and `integrity: record-and-replay`.
[The citation](proof/retry.cite.json) binds the pack to bundle
`sha256-ed35538358ddfa1fbd95e2e617e3675ae8d41e5f4769659d165c3f2864d6c440`.
The smoke test also rebuilds after changing just the watcher note. Both
commands reject that valid but different image, even though the retry
note is unchanged. New searches have their own receipt IDs and timestamps.

The receipt checks the search result and access decision. It cannot
establish the cause of a slowdown. See [portable receipts](../../docs/guides/receipt-bundle.md)
and [verified answers](../../docs/guides/verified-answer.md).
