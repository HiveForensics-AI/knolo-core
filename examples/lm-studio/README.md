# LM Studio

MCP server config for [LM Studio](https://lmstudio.ai) (0.3.17 or later, when LM Studio became an MCP host). The server runs over stdio and does not need an API key. Everything stays local: LM Studio runs a local model, and Knolo mounts a pinned local Knowledge Image.

## Configuration

LM Studio reads MCP server definitions from `~/.lmstudio/mcp.json` on macOS and Linux (`%USERPROFILE%\.lmstudio\mcp.json` on Windows), following Cursor's `mcp.json` notation. You do not have to find the file by hand: in the app, open the **Program** tab in the right-hand sidebar and choose **Install → Edit mcp.json**.

The sample is [`mcp.json`](mcp.json):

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

If your `mcp.json` already has servers, copy only the inner `"knolo": { ... }` entry into the existing `mcpServers` object — pasting a second `mcpServers` wrapper makes the file invalid and no servers load. Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP config pointing at a pinned local Knowledge Image. A missing or relative path fails closed. `npx` and Node 20+ must be on the `PATH` LM Studio uses. The server does not listen on a port.

Save the file, enable the `knolo` server for the chat, and load a tool-capable model. LM Studio asks for confirmation before each tool call; manage allowed tools under **App Settings → Tools & Integrations**.

## Smoke test

From the repository root, after building `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/lm-studio/smoke.mjs
```

`smoke.mjs` validates `mcp.json`, mounts the pinned demo image in [`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, runs `initialize`, `tools/list`, `knolo_status`, and `knolo_search` over stdio, confirms a `qr_` receipt file is written to `auditDir`, and confirms that a missing config fails closed. It does not call `npx` and does not contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [LM Studio integration](../../docs/integrations/lm-studio.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
