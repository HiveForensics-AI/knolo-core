# Qwen Code

Qwen Code is an open-source terminal coding agent. It can launch the published Knolo MCP server over stdio, and it can install this repository as a Gemini-style extension. The example is [`examples/qwen-code/settings.json`](../../examples/qwen-code/settings.json). Knolo does not call a model and does not read an API key. The host owns the model.

Qwen Code reads stdio servers from `mcpServers` in `settings.json`. `qwen mcp add knolo npx -y @knolo/mcp@0.2.4 --config /absolute/knolo-mcp.json --scope user` writes that block into `~/.qwen/settings.json`; `--scope project` writes to `.qwen/settings.json` in the workspace. Both forms were checked against `qwen-code` 0.30.0.

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP config that points at a pinned local Knowledge Image. A missing or invalid config fails closed. `npx` and Node must be on the PATH Qwen Code uses. `@knolo/mcp@0.2.4` is the npm release. The server does not listen on a port. There is no remote URL.

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.4", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

`qwen extensions install https://github.com/HiveForensics-AI/knolo-core` also works on `qwen-code` 0.30.0. The CLI labels the package `Origin: Gemini`, shows the bundled `knolo` server, and prompts for the extension setting **Knolo MCP config**, which takes the same absolute path. `qwen extensions list` then reports `knolo (0.2.4)` with MCP server `knolo`. The prompt needs a terminal. The Claude Code marketplace source (`<marketplace-url>:knolo`) was not tested.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. Each hit carries an object id and the image state root. Each kept term is a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model. An unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

Continuous integration starts the workspace `@knolo/mcp` stdio entry against a pinned fixture, lists the four core tools, checks that a search returns a receipt, and checks that a missing config exits before a tool call. It does not install the Qwen Code app.

Server configuration is documented in the [`@knolo/mcp` README](../../packages/mcp/README.md).
