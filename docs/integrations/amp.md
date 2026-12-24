# Amp

Amp can launch the published Knolo MCP server over stdio. The example is
[`examples/amp/settings.json`](../../examples/amp/settings.json).
Knolo does not call a model and does not read an API key. The host owns the
model.

Add the `amp.mcpServers.knolo` entry to `~/.config/amp/settings.json` (on
Windows: `%USERPROFILE%\.config\amp\settings.json`) or to `.amp/settings.json`
in a project workspace:

```json
{
  "$schema": "https://ampcode.com/cli-settings.schema.json",
  "amp.mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Or add it with the Amp CLI:

```bash
amp mcp add knolo -- npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP config
that points at a pinned local Knowledge Image. A missing or relative path fails
closed. `npx` and Node 20+ must be on the `PATH` Amp uses. `@knolo/mcp@0.2.6`
is the npm release. The server does not listen on a port.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/amp/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).
