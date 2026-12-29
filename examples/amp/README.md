# Amp

MCP server config for [Amp](https://ampcode.com). The server runs over stdio and does not need a model API key.

## Configuration

Amp reads MCP server definitions from `~/.config/amp/settings.json` (on Windows: `%USERPROFILE%\.config\amp\settings.json`) or project-level `.amp/settings.json`. The sample is [`settings.json`](settings.json):

```json
{
  "$schema": "https://ampcode.com/cli-settings.schema.json",
  "amp.mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

You can also add the server from the Amp CLI:

```bash
amp mcp add knolo -- npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

Pass `--workspace` to write into `.amp/settings.json` in the current project instead of global user settings.

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP config pointing at a pinned local Knowledge Image. A missing or relative path fails closed. `npx` and Node 20+ must be on the `PATH` Amp uses.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/amp/smoke.mjs
```

`smoke.mjs` checks `settings.json`, mounts the pinned demo image in [`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, checks that a missing config fails closed, runs `initialize`, `tools/list`, `knolo_status`, and `knolo_search` over stdio, checks that a `qr_` receipt file is written to `auditDir`, and verifies the exported redacted receipt bundle with `knolo receipt verify`. It runs fully offline without calling `npx` or a model.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Amp integration](../../docs/integrations/amp.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)

## License

Apache-2.0
