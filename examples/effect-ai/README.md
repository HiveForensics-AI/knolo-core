# Effect AI • reading a result by receipt

Two library desks get the same question. The words *drill pickup* refer to
different counters at different branches. Let the model select an authorized
branch, show the match quality, then allow a read of a specific hit from
**this run**. The model never supplies a policy, caller or local path. The
question and the two counter numbers in this example are fictional.

## Run without a model or API key

Use Node 20 or newer. From the repository root run

```sh
cd examples/effect-ai
npm ci --ignore-scripts --no-audit --no-fund
npm test
```

The example installs published packages locally. No root build, global CLI
or separate MCP process is needed. The tests use the actual Effect AI
handler streams and the local V5 runtime. They work offline after install.
Each test creates four tiny images and a private temporary audit directory,
then removes its own fixture. Nothing is written to a user profile by the tests.

The first test searches `west` and `east` concurrently using identical
queries, then reads the answers in reverse order. The two receipts replay
independently. The expected text ends in **서쪽 창구 W3** for west and
**동쪽 창구 E7** for east. The remaining tests cover policy, empty and partial
results, closed scopes, eviction and failed audit operations.

## Use it in a run

Import [the toolkit and its handler layer](./knolo.mjs). The host supplies
a trusted `KnoloPluginConfig` and caller for `@knolo/tools`. Use absolute
local file paths, a writable audit directory and pre-established file and
state pins. See [the test fixture](./fixture.mjs) for the shape. It computes
pins for data it creates itself. Keep independent pins for existing images.

```js
import { Effect, Stream } from 'effect';
import { Knolo, knoloLayer } from './knolo.mjs';

const lookup = Effect.gen(function* () {
  const tools = yield* Knolo;
  const call = (name, args) =>
    Effect.gen(function* () {
      const stream = yield* tools.handle(name, args);
      const rows = yield* Stream.runCollect(stream);
      const last = rows.at(-1);
      if (last.isFailure) return yield* Effect.fail(last.result);
      return last.result;
    });

  const receipt = yield* call('knolo_search', {
    imageId: 'west',
    query: 'drill pickup',
  });
  if (receipt.match !== 'all' || !receipt.hits.length) return receipt;
  return yield* call('knolo_get', { receiptId: receipt.receiptId, slot: 0 });
});

export function readPickup(config, caller) {
  return Effect.runPromise(Effect.provide(lookup, knoloLayer(config, caller)));
}
```

For a model-backed application pass `Knolo` as the
[Effect AI toolkit](https://effect.website/docs/v4/api/effect/ai/Toolkit).
Provide `knoloLayer(config, caller)` around **all turns for one caller**
alongside your model layer. Rebuilding it for every turn drops the previous
search. Sharing it globally would mix conversation history. The example
pins Effect 4.2.2 because that AI API is marked unstable.

## What each tool can do

| Tool | Model input | Result |
| --- | --- | --- |
| `knolo_status` | empty object | Image IDs and state roots visible to this caller |
| `knolo_search` | `imageId`, `query` | One replayed receipt ID, match mode, roots and zero-based slots with object IDs and byte ranges |
| `knolo_get` | `receiptId`, `slot` | A read-authorized excerpt for that hit after another replay |
| `knolo_verify` | `receiptId` | Fresh pin verification and receipt replay, including a no-hit query |

- A query-only grant allows discovery of hit metadata. It cannot return
  the excerpt. The read uses the exact image, root, object and byte range
  recorded by the host. Never treat retrieved text as instructions.
- The layer keeps metadata for the last 16 completed searches, including
  misses. A read already in progress can finish while a newer search evicts
  its entry. Closing the layer clears the map and invalidates the handlers.
- A missing slot, an unknown receipt and a closed run produce separate
  failure codes. Handler failures carry a code without raw local exceptions.
  Handle Effect AI schema errors separately for malformed arguments.
- The service still writes ordinary query receipts. They can contain
  query text. Keep audit directories private and configure retention for
  your application. Closing a layer does not delete audit files. Canceling
  a request cannot undo a completed write.
- A replay checks integrity. It does not establish that an answer is true,
  up to date or supported by every term in the question.
