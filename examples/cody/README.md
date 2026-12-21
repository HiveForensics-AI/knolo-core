# Sourcegraph Cody

MCP server configuration and offline smoke test for
[Sourcegraph Cody](https://sourcegraph.com/cody) (VS Code `settings.json` and
JetBrains `cody_settings.json`). The server runs locally over stdio and does not
require a vector database or hosted API key.

## Configuration

Add the `cody.mcpServers.knolo` entry from [`settings.json`](./settings.json) to
your VS Code `settings.json` (or JetBrains `cody_settings.json` using an
absolute path to `npx` if `PATH` is not inherited by the IDE):

```json
{
  "cody.mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your pinned Knolo
MCP config. Node.js 20+ and `npx` must be available.

## Offline Smoke Test

Run the self-contained smoke test from the repository root (no network or API
key required):

```bash
npm run build --workspace @knolo/mcp
node examples/cody/smoke.mjs
```

The smoke test validates `examples/cody/settings.json`, confirms `@knolo/mcp`
fails closed on both a missing config path and a tampered SHA-256 pin, mounts
[`examples/glama/demo.v5`](../glama/demo.v5) over stdio, and verifies
`knolo_status`, `knolo_verify`, `knolo_search` (with receipt issuance), and
`knolo_get`.

Receipts verify integrity and deterministic replay against the pinned Knowledge
Image; they are not external truth claims.

## Related

- [Sourcegraph Cody integration guide](../../docs/integrations/cody.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## License

Apache-2.0
