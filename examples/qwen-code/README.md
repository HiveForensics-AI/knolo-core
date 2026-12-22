# Qwen Code

MCP server config for [Qwen Code](https://github.com/QwenLM/qwen-code), the
open-source terminal coding agent. The server runs over stdio and does not
need an API key.

## Configuration

Qwen Code loads stdio MCP servers from `mcpServers` in `settings.json`:
user scope is `~/.qwen/settings.json`, project scope is
`.qwen/settings.json` in the project root. The sample is
[`settings.json`](settings.json):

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

Merge the `mcpServers.knolo` block into your `settings.json` and replace
`/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP config
pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Qwen Code uses. The
server does not listen on a port.

The equivalent CLI command (writes to user scope by default; add
`--scope project` for project scope) is:

```bash
qwen mcp add knolo npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

Then start `qwen` and run `/mcp` to confirm the `knolo` server is connected
and its tools are listed. In an untrusted folder Qwen Code skips MCP
connections, and a project-scope server may need approval first
(`qwen mcp approve knolo`).

## Extension install (not verified)

Qwen Code documents that `/extensions install` (and
`qwen extensions install`) accepts Gemini CLI extensions and Claude Code
Marketplace plugins, converting `gemini-extension.json` to
`qwen-extension.json` and preserving MCP servers and settings. This
repository ships a Gemini CLI extension manifest at the root
([`gemini-extension.json`](../../gemini-extension.json), pinned to
`@knolo/mcp@0.2.6` with a `KNOLO_MCP_CONFIG` setting), so the documented
install command would be:

```bash
qwen extensions install https://github.com/HiveForensics-AI/knolo-core
# or, inside Qwen Code:
/extensions install https://github.com/HiveForensics-AI/knolo-core
```

**This path has not been tested against a live Qwen Code install** (no
Qwen Code version is claimed here), and the Claude plugin path has not been
tested either. Until a maintainer or contributor verifies it and records
the Qwen Code version used, the `settings.json` / `qwen mcp add` route
above is the supported route. If you test the extension install, please
report the Qwen Code version and whether the `KNOLO_MCP_CONFIG` setting
was prompted for and passed through to the server.

## Smoke test

From the repository root, after building `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/qwen-code/smoke.mjs
```

`smoke.mjs` validates `settings.json`, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`,
runs `initialize`, `tools/list`, `knolo_status`, `knolo_search`, and
`knolo_verify` over stdio, confirms a `qr_` receipt file is written to
`auditDir`, and confirms that a missing config fails closed. It does not
call `npx`, does not run Qwen Code, and does not contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Qwen Code integration](../../docs/integrations/qwen-code.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
