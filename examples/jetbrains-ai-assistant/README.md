# JetBrains AI Assistant

MCP server config for [JetBrains AI Assistant](https://www.jetbrains.com/help/ai-assistant/mcp.html)
across JetBrains IDEs (IntelliJ IDEA, PyCharm, WebStorm, GoLand, Rider, CLion,
and PhpStorm). The server runs locally over stdio and does not need an API key.

## Configuration

In your JetBrains IDE, open
**Settings -> Tools -> AI Assistant -> Model Context Protocol (MCP)**, click
**Add** -> **As JSON**, and paste [`mcp.json`](mcp.json):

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
config pointing at a pinned local Knowledge Image (for example,
`C:\Users\alice\knolo\knolo-mcp.json` on Windows or
`/Users/alice/knolo/knolo-mcp.json` on macOS). A missing or relative path fails
closed. `npx` and Node 20+ must be on the `PATH` the IDE uses. The server does
not listen on a port and exposes no remote URL.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/jetbrains-ai-assistant/smoke.mjs
```

To run the full `node:test` verification suite (including fail-closed checks and
portable receipt export, verify, and cite):

```bash
node --test packages/mcp/test/jetbrains-ai-assistant.test.mjs
```

`smoke.mjs` validates `mcp.json`, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, runs
`initialize`, `tools/list`, `knolo_status`, `knolo_verify`, `knolo_search`, and
`knolo_get` over stdio, confirms a `qr_` query receipt is written to
`auditDir`, exports and verifies a redacted portable receipt bundle via
`@knolo/cli`, and confirms missing, relative, and tampered configurations fail
closed. It does not call `npx`, does not call a model, and does not contact the
network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments cannot
set the caller, the image, or the policy.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [JetBrains AI Assistant integration](../../docs/integrations/jetbrains-ai-assistant.md)
- [Portable receipt bundle](../../docs/guides/receipt-bundle.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
