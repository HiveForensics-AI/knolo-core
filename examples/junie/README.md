# Junie

MCP server config for [Junie](https://junie.jetbrains.com), the JetBrains
coding agent. The server runs over stdio and does not need an API key.

## Configuration

Junie reads MCP servers from a JSON file with a top-level `mcpServers` key:

- Project scope: `.junie/mcp/mcp.json` at the project root. It can be checked
  in, so everyone on the project gets the same server.
- User scope: `~/.junie/mcp/mcp.json`. It is private to your account.

The sample is [`.junie/mcp/mcp.json`](.junie/mcp/mcp.json), laid out as it
would be in a project:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.4",
        "--config",
        "/absolute/knolo-mcp.json"
      ],
      "timeout": 120000
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Junie uses. The server
does not listen on a port.

`timeout` is in milliseconds. Junie accepts values from `1000` to `3600000` and
rejects anything else, so `60` is not valid. It defaults to 60 seconds per
request, which the first `npx` start of a package can exceed, so the sample
allows 120 seconds.

Do not put secrets in a project file that is checked in. The Knolo server needs
none: pins, policy and the audit directory live in `knolo-mcp.json`.

To check the server, run `/mcp` in Junie CLI. It lists each configured server
with a status (`Active`, `Failed`, and so on) and lets you reconnect one.

## Smoke test

From the repository root, after building `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/junie/smoke.mjs
```

`smoke.mjs` checks the sample against the rules above (top-level `mcpServers`
only, a pinned `@knolo/mcp@0.2.4`, an absolute `--config`, a `timeout` between
1000 and 3600000). It then starts the workspace server with the arguments taken
from that file, in the example folder as the working directory, mounts the
pinned demo image in [`examples/glama`](../glama/README.md) with a temporary
`knolo-mcp.json`, and runs `initialize`, `tools/list`, `knolo_status` and
`knolo_search` over stdio. It confirms a `qr_` receipt file is written to
`auditDir`, and that a missing config fails closed. It does not call `npx` and
does not contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Junie integration](../../docs/integrations/junie.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
