# Sourcegraph Cody Integration

Connect [Sourcegraph Cody](https://sourcegraph.com/cody) to a local,
digest-pinned Knolo Knowledge Image over stdio using `@knolo/mcp@0.2.5`.

## Setup

1. Build or obtain a pinned Knowledge Image (`.v5`) and its `knolo-mcp.json`
   config containing the image's `sha256` digest.
2. Add the `cody.mcpServers` block from
   [`examples/cody/settings.json`](../../examples/cody/settings.json) into your
   VS Code `settings.json` (or JetBrains `cody_settings.json`):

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

3. Restart or reload Cody so it initializes the `knolo` stdio MCP server.

## Verification

Verify the configuration and stdio tool lifecycle locally without network calls:

```bash
npm run build --workspace @knolo/mcp
node examples/cody/smoke.mjs
```

When mounted cleanly, Cody receives `knolo_status`, `knolo_verify`,
`knolo_search`, and `knolo_get`. Any digest mismatch between `knolo-mcp.json`
and the mounted `.v5` image fails closed at startup.

Receipts are integrity and replay checks against the pinned image, not truth
claims.
