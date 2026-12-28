# opcode

opcode can launch the published Knolo MCP server over stdio. The example is
[`examples/opcode/mcp.json`](../../examples/opcode/mcp.json). Knolo does not
call a model and does not read an API key. The host owns the model.

opcode is a GUI app and toolkit for Claude Code that manages Model Context
Protocol servers from a central UI. In the app, use
**Menu -> MCP Manager -> Add Server -> Configure**. opcode's README documents
adding servers manually or via JSON, importing from a Claude Desktop
configuration, and testing connections before using them. It does not
document the JSON field names, so the example holds the entry in the Claude
Desktop `mcpServers` shape that the documented import consumes:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Import [`examples/opcode/mcp.json`](../../examples/opcode/mcp.json) with your
real config path from the MCP Manager, or enter the same `command` and `args`
values manually and test the connection before using it.

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` opcode uses.
`@knolo/mcp@0.2.6` is the npm release. The server does not listen on a port.
There is no remote URL.

Pins, policy, and the audit directory stay in the config file. Tool arguments
cannot set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root. The server
writes receipts only to `auditDir`, never to stdout, which is the JSON-RPC
channel the MCP Manager expects to stay clean.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/opcode/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). opcode's MCP Manager is
documented at https://github.com/winfunc/opcode.
