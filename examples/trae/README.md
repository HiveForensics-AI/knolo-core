# trae

MCP server config for [Trae](https://docs.trae.ai). The server runs
over stdio and does not need an API key.

## Configuration

Trae reads MCP servers from a top-level `mcpServers` map. For one
project, enable **Settings → MCP → Enable Project MCP**, then put the
entry in `.trae/mcp.json` at the project root. For every project, add
the same JSON under **Settings → MCP → Add → Create Manually** (or
paste it through **Raw Config (JSON)**).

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

Replace `/absolute/knolo-mcp.json` with the path to a Knolo MCP config
pointing at a pinned local Knowledge Image. The config must be an
absolute path. Trae expands `${workspaceFolder}` in config values, so
a project-relative config can be written as
`${workspaceFolder}/knolo-mcp.json` once it resolves to a real file.
`command` must be on PATH or a full path without spaces; `npx` and
Node 20+ must be reachable from Trae.

Only enable Project MCP for repositories you trust: a project
`mcp.json` runs local commands.

## Install

1. Copy `mcp.json` from this directory to `.trae/mcp.json` in your
   project root (create `.trae/` if needed).
2. Edit the `--config` path to your pinned `knolo-mcp.json`.
3. In Trae, open **Settings → MCP**, turn on **Enable Project MCP**,
   and confirm. Add the server to your agent under the agent's MCP
   tool settings.
4. Ask the agent to search the mounted pack. The session exposes
   `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

Receipts are integrity checks, not truth claims.

## Smoke test

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/trae/smoke.mjs
```

The smoke test checks that the shipped `mcp.json` pins the workspace
`@knolo/mcp` version and an absolute `--config` path, builds a
one-chunk fixture image, starts the MCP server over stdio the way
Trae launches it, lists the four core tools, and checks that a search
returns a receipt naming the pinned state root. It does not call the
public registry and does not publish a pack.

## Related

- [Trae integration](../../docs/integrations/trae.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details
- Trae MCP reference: https://docs.trae.ai/ide/add-mcp-servers

---

## License

Apache-2.0
