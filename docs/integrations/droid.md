# Factory Droid Integration

Connect [Factory Droid](https://docs.factory.ai/cli/configuration/mcp) (the
Droid CLI) to a local, digest-pinned Knolo Knowledge Image over stdio using
`@knolo/mcp@0.2.5`. Knolo runs locally, does not call a model, and does not
read a model API key.

## Setup

1. Build or obtain a pinned Knowledge Image (`.v5`) and its `knolo-mcp.json`
   config containing the image's `sha256` digest and `stateRoot`.
2. Add the `mcpServers.knolo` entry from
   [`examples/droid/mcp.json`](../../examples/droid/mcp.json) to your user-level
   `~/.factory/mcp.json` or project-level `.factory/mcp.json`:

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

Or register the server via the Droid CLI:

```bash
droid mcp add knolo npx -y @knolo/mcp@0.2.5 --config /absolute/knolo-mcp.json --type stdio
```

3. Start `droid` and run `/mcp` to confirm the `knolo` stdio server is
   connected.

## Verification

Verify the configuration and stdio tool lifecycle locally without network calls:

```bash
npm run build --workspace @knolo/mcp
node examples/droid/smoke.mjs
```

When mounted cleanly, Droid receives `knolo_status`, `knolo_verify`,
`knolo_search`, and `knolo_get`. Any missing config path or SHA-256 /
`stateRoot` pin mismatch between `knolo-mcp.json` and the mounted `.v5` image
fails closed at startup.

Receipts are integrity and deterministic replay checks against the pinned image,
not external truth claims.

## Related

- [`examples/droid/README.md`](../../examples/droid/README.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)
