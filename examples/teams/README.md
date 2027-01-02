# Microsoft Teams: cite a local Knowledge Image

This example returns a [Teams SDK](https://github.com/microsoft/teams.ts)
`MessageActivityInput` with numbered citations, not a model-generated answer.
Each citation opens a card with the query receipt id, state root, object id and
source byte range. A receipt lets an operator replay retrieval; it does not
establish the truth of the source.

## Offline test

From the repository root, using Node.js 22.12 or newer:

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
npm ci --prefix examples/teams
npm test --prefix examples/teams
```

The tests build the [shared support fixture](../google_adk_python/prepare-fixture.mjs),
check the citation against a second mount and replay its receipt. No Teams
account, model, API key or network connection is needed after installation.

## In a Teams app

Register the handler in an existing Teams SDK app **after** authorizing the
conversation for this image. Use a separate trusted configuration for each
audience. The example uses the [MCP configuration](../../packages/mcp/README.md)
in process; it does not start a server or read a user-supplied mount or
caller identity.

```js
import { openTeamsSearch } from './reply.mjs';

const search = await openTeamsSearch(process.env.KNOLO_MCP_CONFIG);
app.on('message', async ({ activity, reply }) => {
  const query = activity.text?.trim();
  if (query) await reply(await search(query));
});
```

Set `KNOLO_MCP_CONFIG` to an absolute config file path. The app loads a
snapshot at startup; reopen it to pick up new pins. The handler sends up to
three previews, marks partial matches, and omits citations on a miss. Only
use it for passages approved for sharing with everyone in the conversation.
Keep the audit directory private: it includes the query text. Handle errors
in the host without sending exception messages or local paths to Teams.
