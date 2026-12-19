# Factory Droid

MCP server configuration and offline smoke test for
[Factory Droid](https://docs.factory.ai/cli/configuration/mcp) (`~/.factory/mcp.json`
or project-level `.factory/mcp.json`). The server runs locally over stdio and
does not require a vector database or hosted API key.

## Configuration

Add the `mcpServers.knolo` entry from [`mcp.json`](./mcp.json) to
`~/.factory/mcp.json` (user-level) or `.factory/mcp.json` (project-level):

```json
{
  "mcpServers": {
    "knolo": {
      "type": "stdio",
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.5",
        "--config",
        "/absolute/knolo-mcp.json"
      ],
      "disabled": false
    }
  }
}
```

Or add it from your terminal with the Droid CLI:

```bash
droid mcp add knolo npx -y @knolo/mcp@0.2.5 --config /absolute/knolo-mcp.json --type stdio
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your pinned Knolo
MCP config. Node.js 20+ and `npx` must be available. Inside `droid`, run `/mcp`
to inspect the connected server and tools.

## Offline Smoke Test

Run the self-contained smoke test from the repository root (no network or API
key required):

```bash
npm run build --workspace @knolo/mcp
node examples/droid/smoke.mjs
```

The smoke test validates `examples/droid/mcp.json`, confirms `@knolo/mcp` fails
closed on a missing config path, a tampered SHA-256 pin, and a tampered
`stateRoot` pin, mounts [`examples/glama/demo.v5`](../glama/demo.v5) over stdio,
and verifies `knolo_status`, `knolo_verify`, `knolo_search` (with receipt
issuance), and `knolo_get`.

Receipts verify integrity and deterministic replay against the pinned Knowledge
Image; they are not external truth claims.

## Related

- [Factory Droid integration guide](../../docs/integrations/droid.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## License

Apache-2.0
