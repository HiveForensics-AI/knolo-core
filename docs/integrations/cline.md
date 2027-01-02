# Cline

Cline can launch the published Knolo MCP server over stdio. The example is
[`examples/cline/cline_mcp_settings.json`](../../examples/cline/cline_mcp_settings.json).
Knolo does not call a model and does not read an API key. The host owns the
model.

Add the `mcpServers.knolo` entry to `cline_mcp_settings.json`. Open it from the
Cline **MCP Servers** panel with **Configure MCP Servers**:

- macOS: `~/Library/Application Support/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json`
- Windows: `%APPDATA%\Code\User\globalStorage\saoudrizwan.claude-dev\settings\cline_mcp_settings.json`
- Linux: `~/.config/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json`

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

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP config
that points at a pinned local Knowledge Image. A missing or relative path fails
closed. `npx` and Node 20+ must be on the `PATH` Cline uses. `@knolo/mcp@0.2.7`
is the npm release. The server does not listen on a port. There is no remote
URL.

Cline asks for approval on each tool call unless the tool is listed in
`autoApprove`. The server is read-only, so approving a tool does not let the
agent write knowledge or change pins.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root. Each kept term is
a whole word. Unquoted stopwords and terms shorter than 3 characters are
dropped.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the
plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/cline/smoke.mjs
```

The smoke test validates the settings file, lists the four core tools, checks
that a search returns a receipt, and confirms that a missing config exits before
a tool call. It does not install Cline and does not contact the network.

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). The image pins and the
settings block are also in
[`llms-install.md`](../../packages/mcp/llms-install.md).
