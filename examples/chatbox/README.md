# Chatbox

MCP server config for the [Chatbox](https://chatboxai.app) desktop app. The
server runs over stdio, does not need an API key, and is desktop-only: Chatbox
launches the local process on your machine. The host owns the model; Knolo does
not call a model.

## Configuration

In Chatbox, open **Settings → MCP** and add a custom **Local (stdio)** server,
or import the JSON shape in [`mcp_config.json`](mcp_config.json). The same
values are:

| Field    | Value                                                                  |
| -------- | ---------------------------------------------------------------------- |
| Name     | `knolo`                                                                |
| Type     | Local (stdio)                                                          |
| Command  | `npx`                                                                  |
| Args     | `-y @knolo/mcp@0.2.5 --config /absolute/knolo-mcp.json`                |
| Env      | empty                                                                  |

The JSON file is the single-entry `mcpServers` form Chatbox's importer accepts:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` Chatbox uses. Chatbox
requires a custom server to pass its **Test** connection check before it can be
saved, and MCP tools are available in **Work Mode**. Enablement is global. The
server does not listen on a port, so there is no remote URL to configure.

## Smoke test

From the repository root, after building `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/chatbox/smoke.mjs
```

`smoke.mjs` validates the `mcpServers` import shape and the pinned command,
mounts the pinned demo image in [`examples/glama`](../glama/README.md) with a
temporary `knolo-mcp.json`, runs `initialize`, `tools/list`, `knolo_status`,
and `knolo_search` over stdio, confirms a `qr_` receipt file is written to
`auditDir`, and confirms that a missing config fails closed. It does not call
`npx` and does not contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Chatbox integration](../../docs/integrations/chatbox.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
