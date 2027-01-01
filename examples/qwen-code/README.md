# Qwen Code

MCP server config for [Qwen Code](https://github.com/QwenLM/qwen-code), the
open-source terminal coding agent. The server runs over stdio and does not need
an API key. The host owns the model.

## Configuration

Qwen Code reads MCP server definitions from the `mcpServers` block of
`~/.qwen/settings.json` (global) or `.qwen/settings.json` (workspace). The
sample is [`settings.json`](settings.json):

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

The same server can be registered from the command line:

```bash
qwen mcp add knolo -- npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

Replace `/absolute/knolo-mcp.json` with the absolute path of your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Qwen Code uses.
`@knolo/mcp@0.2.6` is the current npm release, the same version pinned by this
repository's [`gemini-extension.json`](../../gemini-extension.json). The server
does not listen on a port. Save the file and `/mcp` in Qwen Code lists the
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

## Extensions route

Qwen Code's `/extensions install` also accepts Gemini CLI extensions and Claude
Code Marketplace plugins. This repository ships both entry points
(`gemini-extension.json` and the plugin under `plugins/knolo`), so users of a
Qwen Code build with extension support can try:

```bash
/extensions install https://github.com/HiveForensics-AI/knolo-core
```

That route was not verified against a live Qwen Code install for this example;
the `mcpServers` route above is the one covered by the smoke test. The
extension entry points may need `KNOLO_MCP_CONFIG` set in the environment
because the bundled manifests do not pass `--config`.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/qwen-code/smoke.mjs
```

The smoke test is offline: it validates the sample config shape, starts the
workspace `@knolo/mcp` stdio server against the pinned
[`examples/glama`](../glama) image, checks `initialize`, `tools/list`,
`knolo_status`, `knolo_search` with a receipt, and confirms a missing config
fails closed.
