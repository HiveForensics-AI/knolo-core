# Select a passage with the Microsoft Copilot SDK

A desk assistant has two return policies. Audio gear is due at 16:00.
The café display case is due at noon. Let a model select a passage, then
let the application retrieve the exact words it can show beside an answer.

This example uses the programmatic [Copilot SDK](https://github.com/microsoft/copilot-sdk)
and the in-process [Knolo service](../../packages/knolo-tools/README.md).
It needs no editor, MCP process or changes to the user's Copilot configuration.

## Run the smoke test

Use Node 20.19+ on the 20.x line or Node 22.12+ and a platform supported by
the SDK's native runtime. From this directory run

```sh
npm ci --ignore-scripts
npm run smoke
```

Installation fetches the SDK and a platform-specific binary. The test runs
offline. It builds a two-passage V5 fixture in a temporary directory, pins
the bytes and state root, and starts the SDK in empty mode with a private
data directory. It disables account login, Copilot inference and config
discovery. The only approved tool is `knolo_search`.

[The smoke test](./smoke.test.mjs) uses the SDK's request handler to supply
two scripted model replies in memory. The first calls the tool. The second
reads the actual tool response and returns its source selector. The SDK
does the dispatch, permission check and serialization. No server listens
on the placeholder URL. No API key, subscription or live model is used.

## Use the tool in a host

Create a [KnoloOpenClawService](../../packages/knolo-tools/README.md) with
the host's mounts and private audit directory. Use a fresh turn for each
answer. Only pass a trusted agent ID, SDK session ID and authorized image
ID to [knoloTurn](./turn.mjs).

```js
import { knoloTurn } from './turn.mjs';

const { search, cite } = knoloTurn(service, { agentId, sessionId, imageId });
const session = await client.createSession({
  ...hostOptions,
  sessionId,
  tools: { definitions: [search], availableTools: [search.name] },
});
try {
  const reply = await session.sendAndWait({
    prompt:
      'When is the display case due? Return just the source selector or NONE.',
    maxToolTurns: 2,
  });
  const selected = reply?.data.content.trim();
  if (selected && selected !== 'NONE') {
    const source = await cite(selected);
    console.log(source.content, source.match, source.receiptId);
  }
} finally {
  await session.disconnect();
}
```

The host owns the client, provider, permission handler and user interface.
The test shows a complete setup. For a live model, choose a provider
permitted to see the query and excerpts. The audit directory stores query
text and caller IDs. Treat retrieved text as untrusted data.

## What the application can check

- The SDK call ID becomes the audit record's `caller.runId`. The model
  cannot choose the caller, mount, path or byte offsets.
- Each hit gets a selector consisting of its query receipt ID and a
  one-based position. A later search leaves earlier selections intact.
- `cite` accepts only a selector returned in this turn. It verifies the
  saved receipt against the pinned image, reads the original byte range
  under the read policy and checks that the excerpt is identical.
- If the selected passage cannot be verified, withhold the citation and
  handle the error in the host. A missing or partial match needs review.
  A valid receipt establishes retrieval integrity. The relevance of a
  quote and the accuracy of an answer still require judgment.
