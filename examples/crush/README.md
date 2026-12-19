# Crush (Charm) MCP Example

This example shows how to attach the local-first `@knolo/mcp` stdio server to
[Crush](https://github.com/charmbracelet/crush) using a project `.crush.json`
or user `~/.config/crush/crush.json` configuration.

## Configuration

Copy [`crush.json`](./crush.json) into `.crush.json` in your repository root
(or merge the `mcp.knolo` block into `~/.config/crush/crush.json`) and replace
`/absolute/knolo-mcp.json` with the absolute path to your pinned Knolo MCP
config:

```json
{
  "$schema": "https://charm.land/crush.json",
  "mcp": {
    "knolo": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

- **Local-first only**: `@knolo/mcp` runs over stdio, reads only your local
  pinned `.v5` Knowledge Image, and never opens a network listener or reads a
  model API key.
- **Fail-closed pins**: A missing config path, relative config path, or
  mismatched `sha256` / `stateRoot` pin fails closed before serving hits.
- **Receipts**: Every `knolo_search` writes an `openclaw-knolo-query-v1`
  receipt to `auditDir` before returning excerpts. A receipt is an integrity
  check; it does not mean a claim is proven.

## Offline Smoke Test

Run the self-contained offline smoke test (no network, no API keys) from the
`knolo-core` repository root:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/crush/smoke.mjs
```

The smoke test validates `examples/crush/crush.json`, verifies fail-closed
behavior for both a missing config path and a tampered `sha256` pin, and
exercises `initialize`, `tools/list`, `knolo_status`, `knolo_verify`,
`knolo_search` (with receipt verification), and `knolo_get` over stdio
JSON-RPC.

See [`docs/integrations/crush.md`](../../docs/integrations/crush.md) and the
[`@knolo/mcp` README](../../packages/mcp/README.md) for full configuration
options.
