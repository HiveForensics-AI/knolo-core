# codex

MCP server config for [Codex](https://learn.chatgpt.com/docs/extend/mcp)
(the ChatGPT desktop app, Codex CLI, and IDE extension share it). The
server runs over stdio and does not need an API key.

## Configuration

Codex reads MCP servers from `config.toml`: `~/.codex/config.toml` for
every project, or `.codex/config.toml` in a trusted project. Each
server is a `[mcp_servers.<name>]` table; a stdio server needs
`command`, with optional `args`, `env`, and `cwd`.

```toml
[mcp_servers.knolo]
command = "npx"
args = ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"]
```

Replace `/absolute/knolo-mcp.json` with the path to a Knolo MCP config
pointing at a pinned local Knowledge Image. The config must be an
absolute path. `npx` and Node 20+ must be on the PATH Codex uses.

The same entry can be added from the CLI:

```bash
codex mcp add knolo -- npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

## Install

1. Merge the `[mcp_servers.knolo]` table from `config.toml` in this
   directory into `~/.codex/config.toml`, or copy the file to
   `.codex/config.toml` in a trusted project.
2. Edit the `--config` path to your pinned `knolo-mcp.json`.
3. Restart Codex and run `/mcp` to see the connected server and its
   tools: `knolo_search`, `knolo_get`, `knolo_verify`, and
   `knolo_status`.

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

Receipts are integrity checks, not truth claims.

## Smoke test

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/codex/smoke.mjs
```

The smoke test checks that the shipped `config.toml` pins the workspace
`@knolo/mcp` version and an absolute `--config` path, builds a
one-chunk fixture image, starts the MCP server over stdio the way
Codex launches it, lists the four core tools, and checks that a search
returns a receipt naming the pinned state root. It does not call the
public registry and does not publish a pack.

## Related

- [Codex integration](../../docs/integrations/codex.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details
- Codex MCP reference: https://learn.chatgpt.com/docs/extend/mcp

---

## License

Apache-2.0
