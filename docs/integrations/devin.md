# Devin

Devin can launch the published Knolo MCP server over stdio. The example is
[`examples/devin/mcp.json`](../../examples/devin/mcp.json). Knolo does not
call a model and does not read an API key. The host owns the model.

Devin manages MCP servers on the **Customize -> MCPs** tab, at a personal,
organization, or enterprise scope; the older **Settings -> Connections -> MCP
servers** page redirects there. Add a server for yourself with **+ -> New MCP**;
no admin is needed. Adding one for the whole organization requires the
**Manage MCP Servers** permission.

Devin supports three transport types for custom servers: STDIO, SSE, and HTTP.
This integration uses STDIO, which Devin describes as best for local
CLI-based servers such as `npx`, `uvx`, and Docker. The server is entered in a
web form with Server Name, an optional Short Description, the transport,
Command (required), Arguments, and Environment Variables. The JSON below is
only a record of those form values, matching
[`examples/devin/mcp.json`](../../examples/devin/mcp.json):

```json
{
  "name": "knolo",
  "transport": "stdio",
  "description": "Search, read, and verify a pinned Knolo Knowledge Image",
  "command": "npx",
  "args": ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"],
  "env": {}
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config, in the environment Devin runs the server in, that points at a pinned
local Knowledge Image. A missing or relative path fails closed. `npx` and
Node 20+ must be available where the server runs. `@knolo/mcp@0.2.6` is the
npm release. The server does not listen on a port; there is no remote URL, and
this example passes no environment variables.

STDIO servers cannot be tested from the form: Devin disables **Test tools**
for them and asks you to click **Use MCP** and exercise the tools inside a
session. Before adding the server, run the command yourself once, as Devin's
guidance suggests, to confirm it starts and serves the tool list.

Pins, policy, and the audit directory stay in the config file. Tool arguments
cannot set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root. The server writes
receipts only to `auditDir`, never to stdout, which is the JSON-RPC channel
Devin requires to stay clean.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/devin/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Devin MCP configuration
is documented at https://docs.devin.ai/work-with-devin/mcp.
