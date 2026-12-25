# qoder

MCP server config for [Qoder](https://qoder.com). The server runs over
stdio and does not need an API key.

## Configuration

Qoder reads MCP servers from a top-level `mcpServers` map. A project
`.mcp.json` (or `.qoder/settings.json`) carries the entry; project-level
servers require approval in Qoder before first use.

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.6",
        "--config",
        "/absolute/knolo-mcp.json"
      ]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the path to a Knolo MCP config
pointing at a pinned local Knowledge Image. The config must be an
absolute path. `npx` and Node 20+ must be on the PATH Qoder uses.

## Install

1. Copy `.mcp.json` from this directory into your project root.
2. Edit the `--config` path to your pinned `knolo-mcp.json`.
3. Open the project in Qoder and approve the `knolo` server when asked.
   Qoder IDE Settings → MCP → My Servers shows the connection state and
   the tool list.
4. In Agent mode, ask Qoder to search the mounted pack. The session
   exposes `knolo_search`, `knolo_get`, `knolo_verify`, and
   `knolo_status`.

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

Receipts are integrity checks, not truth claims.

## Smoke test

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/qoder/smoke.mjs
```

The smoke test checks that the shipped `.mcp.json` pins the workspace
`@knolo/mcp` version and an absolute `--config` path, builds a
one-chunk fixture image, starts the MCP server over stdio the way
Qoder launches it, lists the four core tools, and checks that a search
returns a receipt naming the pinned state root. It does not call the
public registry and does not publish a pack.

## Related

- [Qoder integration](../../docs/integrations/qoder.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details
- Qoder MCP reference: https://docs.qoder.com/cli/mcp-reference

---

## License

Apache-2.0
