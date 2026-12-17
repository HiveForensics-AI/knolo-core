# Cline

MCP server config for [Cline](https://github.com/cline/cline). The server runs
over stdio and does not need an API key.

## Configuration

Cline reads MCP server definitions from its MCP settings file
(`cline_mcp_settings.json`). The sample is
[`cline_mcp_settings.json`](cline_mcp_settings.json):

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"],
      "disabled": false,
      "autoApprove": []
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image.

## Smoke test

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/cline/smoke.mjs
```

## Related

- [Cline integration](../../docs/integrations/cline.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## License

Apache-2.0
