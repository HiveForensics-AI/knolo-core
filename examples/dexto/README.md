# Route Knolo searches through Dexto

Two Dexto connections can advertise `knolo_search` at the same time. If billing
and support ask the same question against the same image, even the result
roots match. The receipt still needs to identify the right call.

[server.mjs](./server.mjs) binds each tool by connection ID and tool name.
It passes that identity to Dexto's `MCPManager.callToolDirect` on every call,
so registering another server does not change the target.

## Run the smoke test

From the repository root with Node.js 22.12.0 or newer, install once and run locally.

```sh
npm ci --ignore-scripts --prefix examples/dexto
npm run smoke --prefix examples/dexto
```

The example installs `@dexto/core@1.25.4` and `@knolo/mcp@0.2.7` in this
folder only. The Dexto SDK ships under Elastic License 2.0. The test runs
offline without a model, key, workspace build or Dexto CLI.

[smoke.mjs](./smoke.mjs) starts two stdio servers with the same pinned
[Glama fixture](../glama/) and separate temporary audit directories.
Expect five passing tests. Both searches return the same 30-day refund rule
and verify the image with `knolo_verify`. The test rejects a relative config
path, a reused connection ID, a stale receipt from the same server, and a
matching hit and receipt moved together from the other server.

## Use an existing Dexto manager

Use a fresh connection ID and an absolute Knolo config path. Set the config's
`agentId` to that ID, list it in the mount's `agents`, and give each server its own
`auditDir`. The host owns the manager and calls `disconnectAll()` at shutdown.

```js
import { connectKnolo } from './server.mjs';

const billing = await connectKnolo(manager, 'billing', billingConfigPath);
const { hits } = await billing.search({ query: 'annual enterprise refunds', limit: 1 });
if (hits.length) {
  const { imageId, receiptId } = hits[0];
  const { results } = await billing.verify({ imageId });
  console.log({ connectionId: billing.connectionId, imageId, receiptId, valid: results[0].valid });
}
```

Keep the connection ID with the hit. Read `<receiptId>.json` in that
connection's audit directory and compare the caller, query, object and roots
as the test does. These checks associate a hit with a search. A receipt
does not establish the truth of the text. For portable replay, see the
[receipt bundle guide](../../docs/guides/receipt-bundle.md).
