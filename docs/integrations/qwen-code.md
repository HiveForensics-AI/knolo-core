# Qwen Code

Qwen Code can launch the published Knolo MCP server over stdio. The example is
[`examples/qwen-code/settings.json`](../../examples/qwen-code/settings.json).
Knolo does not call a model and does not read an API key. The host owns the
model.

Qwen Code loads stdio MCP servers from `mcpServers` in `settings.json`
(user scope or project `.qwen/settings.json`); the project `.mcp.json` also
works. Add the `mcpServers.knolo` entry:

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

Or from the CLI:

```bash
qwen mcp add knolo -- npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP
config that points at a pinned local Knowledge Image. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` Qwen Code uses.
`@knolo/mcp@0.2.6` is the npm release. The server does not listen on a port.

Notes from the Qwen Code docs (checked 2026-12-25):

- Settings-based servers hot reload in interactive sessions; a `.mcp.json`
  change needs a restart.
- In an untrusted folder the session skips MCP connections. A project-scope
  server pending approval can be approved with `qwen mcp approve knolo`.
- `--bare` and `--safe-mode` ignore `settings.json` and `.mcp.json`; pass the
  server with `--mcp-config`.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root.

A receipt is an integrity check. It does not mean a claim is proven.
