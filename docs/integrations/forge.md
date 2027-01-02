# Forge

Forge can launch the published Knolo MCP server over stdio. The example is
[`examples/forge/mcp.json`](../../examples/forge/mcp.json). Knolo does not
call a model and does not read an API key. The host owns the model.

Forge is an AI-enhanced terminal development environment. It reads MCP
servers from `.mcp.json` in the project directory, with a global copy at
`~/forge/.mcp.json`; the project-local file takes precedence. Each entry has a
`command`, `args`, and `env`, or a `url` for a remote server:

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

Save the entry as `.mcp.json` at the project root, or import it with
`forge mcp import`. Check the registration with `forge mcp list` and
`forge mcp show`, and reload after edits with `forge mcp reload`.

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` Forge uses.
`@knolo/mcp@0.2.6` is the npm release. The server does not listen on a port.
There is no remote URL.

Pins, policy, and the audit directory stay in the config file. Tool arguments
cannot set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root. The server
writes receipts only to `auditDir`, never to stdout, which is the JSON-RPC
channel Forge expects to stay clean.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/forge/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Forge MCP configuration
is documented at https://github.com/tailcallhq/forgecode.
