# Flowise

Flowise can call the published Knolo MCP server over stdio through its Custom MCP node. The runnable example is [examples/flowise](../../examples/flowise/README.md). Flowise owns the model call; Knolo provides read-only tools and does not require an API key.

The example pins the published npm package:

```bash
npx -y @knolo/mcp@0.2.4 --config /absolute/path/to/knolo-mcp.json
```

The Custom MCP node receives the command and argument list as JSON:

```json
{
  "command": "npx",
  "args": ["-y", "@knolo/mcp@0.2.4", "--config", "/absolute/path/to/knolo-mcp.json"]
}
```

Import [the example flow](../../examples/flowise/flow.json), replace the config placeholder with an absolute path, and configure a model on the Flowise Tool Agent. Leave the Custom MCP actions list empty to expose the mounted server tools.

A mount without a KAR graph exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Search writes an `openclaw-knolo-query-v1` receipt before returning hits. Each hit includes an object id and state root. A receipt is an integrity check; it does not prove that a claim is true. Verification checks the pinned image and policy. An unwritable audit directory returns `AUDIT_UNAVAILABLE` and no search hits.

## Offline test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node --test examples/flowise/smoke.mjs
```

The smoke checks the Flowise export structure and runs the local MCP server against a temporary fixture. It lists the tools, verifies the image, searches for a fixture phrase, reads the result back, and checks the fail-closed audit error. It does not install or start Flowise and does not call a model.

Server configuration is documented in the [`@knolo/mcp` README](../../packages/mcp/README.md).
