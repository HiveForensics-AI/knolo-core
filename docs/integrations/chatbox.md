# Chatbox

Chatbox desktop can launch the published Knolo MCP server over stdio. The
example is [`examples/chatbox/mcp_config.json`](../../examples/chatbox/mcp_config.json).
Knolo does not call a model and does not read an API key. The host owns the
model.

In Chatbox, open **Settings → MCP** and add a custom **Local (stdio)** server,
or import the single-entry JSON in
[`examples/chatbox/mcp_config.json`](../../examples/chatbox/mcp_config.json).
The same values are:

| Field    | Value                                                                  |
| -------- | ---------------------------------------------------------------------- |
| Name     | `knolo`                                                                |
| Type     | Local (stdio)                                                          |
| Command  | `npx`                                                                  |
| Args     | `-y @knolo/mcp@0.2.5 --config /absolute/knolo-mcp.json`                |
| Env      | empty                                                                  |

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` Chatbox uses.
`@knolo/mcp@0.2.5` is the npm release. The server does not listen on a port.
There is no remote URL; stdio servers are desktop-only in Chatbox.

Chatbox requires a custom MCP server to pass its **Test** connection check
before it can be saved. MCP tools are injected in **Work Mode**, and server
enablement is global.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/chatbox/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).
