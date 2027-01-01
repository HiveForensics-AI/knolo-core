# Qwen Code

Qwen Code can launch the published Knolo MCP server over stdio. The example is
[`examples/qwen-code/settings.json`](../../examples/qwen-code/settings.json).
Knolo does not call a model and does not read an API key. The host owns the
model.

Add the `mcpServers.knolo` entry to `~/.qwen/settings.json` (global) or
`.qwen/settings.json` (workspace), or register it from the command line with
`qwen mcp add knolo -- npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json`:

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

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` Qwen Code uses.
`@knolo/mcp@0.2.6` is the npm release, the same version pinned by this
repository's `gemini-extension.json`. The server does not listen on a port.
There is no remote URL. Save the file and `/mcp` in Qwen Code shows the
connection state of the `knolo` server.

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

Qwen Code's `/extensions install` also accepts Gemini CLI extensions and
Claude Code Marketplace plugins. This repository ships both entry points
(`gemini-extension.json` and the plugin under `plugins/knolo`), so a Qwen Code
build with extension support can try
`/extensions install https://github.com/HiveForensics-AI/knolo-core`. That
route was not verified against a live Qwen Code install; the `mcpServers`
route above is the one covered by the smoke test. The extension entry points
may need `KNOLO_MCP_CONFIG` set in the environment because the bundled
manifests do not pass `--config`.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/qwen-code/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Qwen Code MCP
configuration is documented at
https://qwenlm.github.io/qwen-code-docs/en/users/features/mcp/.
