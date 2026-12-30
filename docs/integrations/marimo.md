# marimo

marimo can launch the published Knolo MCP server over stdio. The example is
[`examples/marimo/marimo.toml`](../../examples/marimo/marimo.toml). Knolo does
not call a model and does not read an API key. The host owns the model.

Add the `[mcp.mcpServers.knolo]` block to your user marimo config
(`~/.config/marimo/marimo.toml`, `$XDG_CONFIG_HOME/marimo/marimo.toml`, or
`~/.marimo.toml`) or workspace `marimo.toml`:

```toml
[mcp.mcpServers.knolo]
command = "npx"
args = ["-y", "@knolo/mcp@0.2.7", "--config", "/absolute/knolo-mcp.json"]
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or invalid config
fails closed. `npx` and Node 20+ must be on the `PATH` marimo uses.
`@knolo/mcp@0.2.7` is the npm release. The server does not listen on a port.
There is no remote URL.

Install marimo with MCP dependencies (`pip install "marimo[mcp]"` or
`uvx "marimo[mcp]" edit notebook.py`). The `--mcp` flag exposes marimo's own
MCP server endpoint and is not needed for MCP client usage. Do not place
`[tool.marimo.mcp]` in inline PEP 723 notebook script metadata; marimo strips
`mcp` from inline script metadata for security reasons.

marimo's MCP client documentation notes that MCP client features are
experimental and focuses on built-in presets, while marimo's
`MCPConfig.mcpServers` (`MCPServerStdioConfig`) schema configures named stdio
servers via `command` and `args` and namespaces discovered tools in the chat
panel as `mcp_knolo_<tool_name>` (such as `mcp_knolo_knolo_search`,
`mcp_knolo_knolo_get`, `mcp_knolo_knolo_verify`, and
`mcp_knolo_knolo_status`).

## Security and verification boundaries

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an `imageId`, `objectId`, `stateRoot`, and `receiptId`
(`qr_...`). Use `knolo receipt export`, `knolo receipt verify`, and
`knolo receipt cite` (`@knolo/cli@6.2.14`) to produce a
`knolo-verified-answer-v1` citation object offline (see
[Portable receipt bundle](../guides/receipt-bundle.md) and
[Verified answer](../guides/verified-answer.md)).

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.
`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the
plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

## Offline smoke test

From a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/marimo/smoke.mjs
```

The smoke test parses `examples/marimo/marimo.toml`, mounts two pinned V5
images over workspace `@knolo/mcp` stdio, checks per-pack receipts match hits,
verifies and cites offline, and confirms missing config, tampered pins, and
unwritable `auditDir` fail closed. It does not install or run marimo.

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Additional example notes
are in [`examples/marimo/README.md`](../../examples/marimo/README.md).
