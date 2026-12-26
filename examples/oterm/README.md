# oterm

MCP server config for [oterm](https://ggozad.github.io/oterm/), a local-first
terminal client for Ollama. The server runs over stdio and does not need an API
key.

## Configuration

oterm reads MCP server definitions from the `mcpServers` block in
`config.json`:

- Linux: `~/.local/share/oterm/config.json` (or `$XDG_DATA_HOME/oterm/config.json`)
- macOS: `~/Library/Application Support/oterm/config.json`
- Windows: `%APPDATA%\oterm\config.json`

Run `oterm --data-dir` to print the resolved directory, or override it with
`OTERM_DATA_DIR`. The sample is [`config.json`](config.json):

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

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` oterm uses. The
server does not listen on a port.

### Host-specific constraints

- **Server key name**: oterm only allows letters, digits, underscores, and
  hyphens in `mcpServers` keys (`knolo` is valid; names with dots are
  refused).
- **Qualified tool names**: oterm exposes each tool to the model as
  `{server}_{tool}` (for example `knolo_knolo_search`) and skips any tool
  whose qualified name exceeds 64 characters. Every Knolo MCP tool under the
  `knolo` server key stays well within that limit.
- **Minimal stdio environment**: oterm strips parent environment variables from
  stdio subprocesses except basic OS variables (`HOME`, `LOGNAME`, `PATH`,
  `SHELL`, `TERM`, `USER` on Linux/macOS). Knolo does not need any API
  keys or extra `env` entries.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/oterm/smoke.mjs
```

`smoke.mjs` validates `config.json` against oterm's `mcpServers` rules,
spawns the local workspace `@knolo/mcp` server over stdio with a stripped
oterm-style environment mounting the pinned demo image in
[`examples/glama`](../glama/README.md), runs `initialize`, `tools/list`
(checking the 64-character `{server}_{tool}` limit), `knolo_status`,
`knolo_verify`, `knolo_search` + `qr_` receipt file creation, and
`knolo_get`, and verifies fail-closed behavior for a missing config, a
tampered `sha256` pin, and an unwritable `auditDir`. It does not call
`npx` and does not contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [oterm integration](../../docs/integrations/oterm.md)
