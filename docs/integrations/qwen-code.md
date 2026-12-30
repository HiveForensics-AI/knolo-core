# Qwen Code

Qwen Code can launch the published Knolo MCP server over stdio. The example is
[`examples/qwen-code/settings.json`](../../examples/qwen-code/settings.json).
Knolo does not call a model and does not read an API key. The host owns the
model.

Add the `mcpServers.knolo` entry to `~/.qwen/settings.json` (user scope) or
`.qwen/settings.json` (project scope):

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.7", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Or add it with the Qwen Code CLI:

```bash
qwen mcp add knolo npx -- -y @knolo/mcp@0.2.7 --config /absolute/knolo-mcp.json
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Qwen Code uses.
`@knolo/mcp@0.2.7` is the npm release. The server does not listen on a port.
There is no remote URL.

## Extensions install status

This repository ships [`gemini-extension.json`](../../gemini-extension.json)
(pinned to `@knolo/mcp@0.2.7`, reading `KNOLO_MCP_CONFIG`) and the Claude
plugin under `plugins/knolo/.claude-plugin/plugin.json`. Live
`qwen /extensions install` was not tested against a Qwen Code CLI binary in
this offline build environment, so `settings.json` / `qwen mcp add` remains the
verified supported route.

## Security and verification boundaries

Pins, policy, and the audit directory stay in the config file. Tool arguments
cannot set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an `imageId`, `objectId`, `stateRoot`, and `receiptId`
(`qr_...`). Use `knolo receipt export`, `knolo receipt verify`, and
`knolo receipt cite` to produce a `knolo-verified-answer-v1` citation object
offline (see [Portable receipt bundle](../guides/receipt-bundle.md) and
[Verified answer](../guides/verified-answer.md)).

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.
The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

## Offline smoke test

From a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/qwen-code/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Additional example notes
are in [`examples/qwen-code/README.md`](../../examples/qwen-code/README.md).
