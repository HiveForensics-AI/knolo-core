# TanStack AI · local search with replayable citations

A chat can run three searches in a single turn. Each can return a passage
numbered 1. This example keeps the receipt and source ranges on **each tool
call**, so a UI can reopen the right passage even if the calls finish out of
order. A search that finds nothing still has a receipt.

## Try it offline

Use Node 24.18+ and npm from the repository root. Install dependencies once.
The example has its own lockfile outside the root workspaces.

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
npm ci --prefix examples/tanstack-ai --ignore-scripts
npm run smoke --prefix examples/tanstack-ai
```

The last command needs no API key or network. It runs TanStack AI's real
`chat()` loop with a [scripted model](https://tanstack.com/ai/latest/docs/advanced/testing).
It builds the existing [support fixture](../google_adk_python/prepare-fixture.mjs)
in a temporary directory, calls Knolo in process and cleans up afterwards.

Expect four passes including the parent test. The smoke replays three
receipts (full, partial and empty), reads each cited range back from the
pinned image and checks the next model request. It also checks that extra
identity or mount fields fail before a search, and that a replay failure
returns neither passages nor citations.

## Use it in a server route

Load a trusted, absolute config path on the server. Choose a mount the
configured agent may query. The [binding](./search.ts) uses the read-only
service from `@knolo/mcp` directly. It starts no transport or rebuild watcher.

```ts
import { createKnoloMcp, loadKnoloMcpConfigFile } from '@knolo/mcp';
import { chat } from '@tanstack/ai';
import { bindKnoloSearch, keepReceiptsLocal } from './search.ts';

const host = await createKnoloMcp(await loadKnoloMcpConfigFile(configPath));
const search = bindKnoloSearch(host, 'support-policy');

// Supply your route's adapter, thread ID and messages.
const stream = chat({
  adapter,
  threadId,
  messages,
  tools: [search],
  middleware: [keepReceiptsLocal],
});
```

The tool accepts just `{ query }` and returns `{ match, passages }` with at
most four `{ ref, text }` entries, subject to the host's lower limit. Check
`partial` before relying on any excerpt. A replay checks retrieval integrity.
It cannot establish the truth of an answer.

## Show the sources

Read [result metadata](https://tanstack.com/ai/latest/docs/tools/tool-result-metadata)
from the `TOOL_CALL_RESULT` event, or `part.resultMetadata` in a TanStack
chat UI. Use `metadataSchema.safeParse(event.metadata)` from `search.ts`.
On success, pair `data.knolo.sources` with the passages by `ref` **within
that toolCallId**. The `knolo` object includes `imageId`, `stateRoot` and
`receiptId`. Each source gives the `objectId`, `start` and `end` for
`service.get`. The [test](./smoke.test.ts) shows the round trip.

Put `keepReceiptsLocal` after other middleware that builds provider messages.
It removes `metadata.knolo` from tool messages in the provider copy. The UI
and canonical history retain the metadata. Both the UI and the model receive
the excerpts, so choose an adapter and viewers allowed to see them. Treat
any source identifiers sent back by a browser as untrusted. Keep the audit
directory and caller identity server-side.
