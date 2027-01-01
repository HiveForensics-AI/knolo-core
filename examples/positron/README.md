# Positron (Posit Assistant)

MCP server config for [Positron](https://positron.posit.co) (Posit Assistant).
The server runs over stdio and does not need an API key.

## Configuration

Posit Assistant reads MCP server definitions from
`~/.posit/assistant/settings.json` (global) or
`.posit/assistant/settings.json` (workspace). On Windows the global path is
`%USERPROFILE%\.posit\assistant\settings.json`. The sample is
[`settings.json`](settings.json):

```json
{
  "$schema": "https://assistant.posit.co/schemas/settings.schema.json",
  "mcpServers": {
    "knolo": {
      "type": "local",
      "command": [
        "npx",
        "-y",
        "@knolo/mcp@0.2.6",
        "--config",
        "/absolute/knolo-mcp.json"
      ],
      "enabled": true
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. Posit Assistant expects
`type: "local"` with `command` as an argv array. A missing or relative config
path fails closed. `npx` and Node 20+ must be on the `PATH` Positron uses. The
server does not listen on a port.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/positron/smoke.mjs
```

`smoke.mjs` validates `settings.json`, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, runs
`initialize`, `tools/list`, `knolo_status`, `knolo_search`, and `knolo_verify`
over stdio, confirms a `qr_` receipt file is written to `auditDir`, and confirms
that a missing config fails closed. It does not call `npx` and does not contact
the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Positron integration](../../docs/integrations/positron.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
