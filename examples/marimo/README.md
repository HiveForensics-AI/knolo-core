# marimo

MCP server configuration for [marimo](https://marimo.io) reactive Python
notebooks. The Knolo server runs locally over stdio and does not call a model
or read an API key. The host owns the model.

## Configuration

Add the `[mcp.mcpServers.knolo]` table from [`marimo.toml`](marimo.toml) to
your user marimo config (`~/.config/marimo/marimo.toml`,
`$XDG_CONFIG_HOME/marimo/marimo.toml`, or `~/.marimo.toml`) or workspace
`marimo.toml`:

```toml
[mcp.mcpServers.knolo]
command = "npx"
args = ["-y", "@knolo/mcp@0.2.7", "--config", "/absolute/knolo-mcp.json"]
```

Replace `/absolute/knolo-mcp.json` with the absolute path to a Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or invalid config
fails closed. `npx` and Node 20+ must be on the `PATH` marimo uses. The server
does not listen on a port and has no remote URL.

Do not place `[tool.marimo.mcp]` inside inline PEP 723 notebook script
metadata; marimo ignores `mcp` sections in inline script metadata for security
reasons.

## Install and prerequisites

Install marimo with MCP dependencies:

```bash
pip install "marimo[mcp]"
# or run without a global install:
uvx "marimo[mcp]" edit notebook.py
```

The `--mcp` CLI flag exposes marimo's own MCP server endpoint and is not
required to use marimo as an MCP client.

marimo's MCP client documentation marks MCP client features as experimental
and highlights built-in presets (`presets = ["marimo", "context7"]`), while
marimo's `MCPConfig.mcpServers` (`MCPServerStdioConfig`) schema supports named
stdio servers via `command` and `args`. Discovered tools are exposed in
marimo's chat panel under the `mcp_<server>_<tool>` naming convention
(`mcp_knolo_knolo_search`, `mcp_knolo_knolo_get`, `mcp_knolo_knolo_verify`,
and `mcp_knolo_knolo_status`).

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

Pins, policy, and the audit directory stay in the Knolo config file. Tool
arguments cannot override caller identity, mounted images, or policy.

## Receipts and citations

`knolo_search` writes an `openclaw-knolo-query-v1` receipt (`qr_...`) per
searched mount before returning hits. To export, verify, and emit a
`knolo-verified-answer-v1` citation object offline:

```bash
npx -y @knolo/cli@6.2.14 receipt export <receipt-id> --config /absolute/knolo-mcp.json --out bundle.json
npx -y @knolo/cli@6.2.14 receipt verify bundle.json --pack /absolute/pack.v5
npx -y @knolo/cli@6.2.14 receipt cite bundle.json --pack /absolute/pack.v5
```

Receipts are integrity checks, not proof of truth.

## Offline smoke test

From a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/marimo/smoke.mjs
```

`smoke.mjs` parses `marimo.toml` directly, mounts two pinned V5 Knowledge
Images ([`examples/glama`](../glama/README.md) and a temporary notebook-policy
fixture), drives `@knolo/mcp` over stdio through `initialize`, `tools/list`,
`knolo_status`, `knolo_verify`, `knolo_search`, and `knolo_get`, verifies
per-pack `qr_` receipts match hits from both packs, runs offline
`knolo receipt export`/`verify`/`cite` (`knolo-verified-answer-v1`), and
confirms missing configs, tampered pins, and unwritable `auditDir` fail closed.
It does not invoke `marimo`, `npx`, a model, or the network.

## Related

- [marimo integration](../../docs/integrations/marimo.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)
- [Portable receipt bundle guide](../../docs/guides/receipt-bundle.md)
- [Verified answer guide](../../docs/guides/verified-answer.md)

---

## License

Apache-2.0
