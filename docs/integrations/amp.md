# Amp

Amp can launch the published Knolo MCP server locally over stdio. The
example is [`examples/amp/settings.json`](../../examples/amp/settings.json).
Knolo does not call a model and does not read an API key. The host owns the
model.

Add the `knolo` entry under the literal dotted key `amp.mcpServers` in
`~/.config/amp/settings.json` (global) or `.amp/settings.json` (workspace).
The key is one flat string, not a nested `amp` object:

```json
{
  "amp.mcpServers": {
    "knolo": {
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.7",
        "--config",
        "/absolute/knolo-mcp.json"
      ]
    }
  }
}
```

Or add it from the CLI:

```bash
amp mcp add knolo -- npx -y @knolo/mcp@0.2.7 --config /absolute/knolo-mcp.json
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` Amp uses.
`@knolo/mcp@0.2.7` is the npm release. The server does not listen on a port.
There is no remote URL. A server declared in workspace settings does not run
until it is approved with `amp mcp approve knolo`; `amp mcp doctor` shows
its state.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments
cannot set the caller, the image, or the policy.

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
node examples/amp/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Amp MCP configuration
is documented at https://ampcode.com/docs/customize/mcp.
