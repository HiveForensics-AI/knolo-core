# Two local support desks with mcp-use

Two teams can mount exactly the same policy image, down to the last byte,
and still keep separate audit directories. A search result carries a local
receipt ID. To export it after disconnecting, the host also needs to remember
which server handled the search.

[desks.mjs](desks.mjs) uses the [mcp-use Node client](https://api-reference.mcp-use.com/classes/_mcp-use_client.index.MCPClient.html)
to connect by name. Each connection owns a local Knolo process over stdio.
The reader pairs each hit with its desk before combining results. It requires
an all-term match for this lookup and closes the client even on failure.

## Run the offline smoke

Use Node.js 22.22.2 or newer for this example. From the repository root, install
the workspace and the example's separate dependencies, then run the test.

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
npm ci --prefix examples/mcp-use
npm run smoke --prefix examples/mcp-use
```

[The smoke](smoke.mjs) creates two copies of the [support fixture](../google_adk_python/prepare-fixture.mjs)
in a fresh temporary directory. It disables client telemetry before loading
mcp-use. No model, API key, registry or running server is needed during the test.

The two searches return the same object and state root. Each produces its
own receipt. After closing both servers, the smoke tries each receipt with
the other desk's config and checks that no file was created. With the right
config it exports a caller-redacted bundle, verifies replay and checks the
citation against the image pin. Both desks should print `record-and-replay,
allow` and the 30-day excerpt. A partial match is rejected separately.
The temporary images, audit records and exports are removed on exit.

## Use your own local configs

Set the telemetry preference before importing the client. Pass a map of
trusted desk names to absolute [Knolo config paths](../../packages/mcp/README.md).
Each desk needs a writable, distinct `auditDir`. The server executable is the
one built in this checkout. Only query servers allowed to receive the question.

```js
process.env.MCP_USE_ANONYMIZED_TELEMETRY = 'false';
const { searchDesks } = await import('./desks.mjs');
const desks = new Map([
  ['east', '/srv/east/knolo-mcp.json'],
  ['west', '/srv/west/knolo-mcp.json'],
]);
for (const { desk, hit } of await searchDesks(desks, 'enterprise refunds')) {
  console.log(desk, hit.receiptId);
}
```

For [receipt export](../../docs/guides/receipt-bundle.md), select the original
config with `desks.get(desk)`. Caller redaction retains the query text. Review
it before sharing. Verification checks retrieval integrity and policy. It
cannot establish that the policy text is correct.

Apache-2.0
