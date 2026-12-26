# oterm

[oterm](https://ggozad.github.io/oterm/) can launch the published Knolo MCP
server over stdio for local Ollama chats. The example is
[`examples/oterm/config.json`](../../examples/oterm/config.json). Knolo does
not call a model and does not read an API key. The host owns the model.

Add the `mcpServers.knolo` entry to your oterm `config.json`:

- Linux: `~/.local/share/oterm/config.json` (or `$XDG_DATA_HOME/oterm/config.json`)
- macOS: `~/Library/Application Support/oterm/config.json`
- Windows: `%APPDATA%\oterm\config.json`

Run `oterm --data-dir` to print the resolved location, or set
`OTERM_DATA_DIR` to override it.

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
path fails closed. `npx` and Node 20+ must be on the `PATH` oterm uses.
`@knolo/mcp@0.2.6` is the npm release. The server does not listen on a port.
There is no remote URL.

oterm restricts `mcpServers` keys to letters, digits, underscores, and
hyphens, presents each tool as `{server}_{tool}`, and skips any tool whose
qualified name exceeds 64 characters. With the server key `knolo`, all Knolo
MCP tools fit within that limit. oterm also runs stdio subprocesses with a
minimal inherited environment (`HOME`, `LOGNAME`, `PATH`, `SHELL`,
`TERM`, `USER` on Linux/macOS), which suits Knolo because no API keys or
extra `env` entries are needed.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also
exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and
`knolo_cortex_verify`. Pins, policy, and the audit directory stay in the
config file. Tool arguments cannot set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it
returns hits. Each hit carries an object id and the image state root.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

The server does not download images, write knowledge, or call a model. A
mismatched `sha256` pin exits before serving, and an unwritable audit
directory returns `AUDIT_UNAVAILABLE` and no hits.

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/oterm/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).
