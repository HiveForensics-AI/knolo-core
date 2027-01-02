# Atlassian Rovo Dev CLI

Atlassian Rovo Dev CLI (`acli rovodev`) can launch the published Knolo MCP
server over local stdio. The example is
[`examples/rovo-dev/mcp.json`](../../examples/rovo-dev/mcp.json). Knolo does not
call a model and does not read an API key. The host owns the model.

Add the `mcpServers.knolo` entry to `~/.rovodev/mcp.json` (or run
`acli rovodev mcp` to open the file in your default editor):

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.6",
        "--config",
        "/absolute/knolo-mcp.json"
      ],
      "transport": "stdio"
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP config
that points at a pinned local Knowledge Image. A missing or relative path fails
closed. `npx` and Node 20+ must be on the `PATH` used by `acli rovodev`.
`@knolo/mcp@0.2.6` is the npm release. The server does not listen on a port.
There is no remote URL. In interactive mode, run `/mcp` to check the `knolo`
connection state, inspect available tools, or toggle the server on and off.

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
node examples/rovo-dev/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).
