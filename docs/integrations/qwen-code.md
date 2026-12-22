# Qwen Code

Qwen Code can launch the published Knolo MCP server over stdio. Knolo does not call a model and does not read an API key. The host owns the model.

Qwen Code loads stdio MCP servers from `mcpServers` in `settings.json`. User scope is `~/.qwen/settings.json`; project scope is `.qwen/settings.json` in the project root. Put the `mcpServers.knolo` block from [`examples/qwen-code/settings.json`](../../examples/qwen-code/settings.json) in either file, or write the same entry with the CLI:

```bash
qwen mcp add knolo npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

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

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP config that points at a pinned local Knowledge Image. A missing or invalid config fails closed. `npx` and Node must be on the PATH Qwen Code uses. `@knolo/mcp@0.2.6` is the npm release, the same version pinned in the root [`gemini-extension.json`](../../gemini-extension.json). The server does not listen on a port. There is no remote URL. Run `/mcp` inside Qwen Code to confirm the server connected; in an untrusted folder Qwen Code skips MCP connections, and a project-scope server may need `qwen mcp approve knolo` first.

Qwen Code also documents extension install from Gemini CLI extensions and Claude Code Marketplace plugins (`/extensions install <source>`, or `qwen extensions install <source>`), converting `gemini-extension.json` to `qwen-extension.json` and preserving MCP servers and settings. That makes `qwen extensions install https://github.com/HiveForensics-AI/knolo-core` the documented one-command route for the Knolo Gemini CLI extension. **This route is not verified**: it has not been tested against a live Qwen Code install, no Qwen Code version is claimed, and the Claude plugin route is likewise untested. Until someone tests it and records the Qwen Code version used, the `settings.json` / `qwen mcp add` route above is the supported route.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. Each hit carries an object id and the image state root. Each kept term is a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model. An unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

The offline smoke test in [`examples/qwen-code/smoke.mjs`](../../examples/qwen-code/smoke.mjs) validates the `settings.json` shape, drives the workspace server over stdio against the pinned demo image (`initialize`, `tools/list`, `knolo_status`, `knolo_search` with a `qr_` receipt, `knolo_verify`), and checks that a missing config fails closed. It does not install or run Qwen Code and does not contact the network.

Server configuration is documented in the [`@knolo/mcp` README](../../packages/mcp/README.md).
