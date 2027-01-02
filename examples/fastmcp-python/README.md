# FastMCP (Python)

Stdio MCP client integration for [FastMCP](https://gofastmcp.com/) (Python). Launches `@knolo/mcp@0.2.6` over stdio against a pinned local Knowledge Image with zero listening sockets and zero external API keys.

## Files

- [`mcp_config.json`](mcp_config.json) — FastMCP-compatible `mcpServers.knolo` stdio definition pinned to `@knolo/mcp@0.2.6`
- [`knolo_fastmcp_client.py`](knolo_fastmcp_client.py) — Python `fastmcp.Client` adapter that lists tools, calls `knolo_verify` and `knolo_search`, and extracts the returned `qr_` receipt ID
- [`smoke.mjs`](smoke.mjs) — offline Node smoke test verifying the config, Python adapter contract, real `@knolo/mcp` stdio JSON-RPC lifecycle, pinned receipt verification, and fail-closed startup on missing config

## Configuration

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Run the Python client against a local `knolo-mcp.json`:

```bash
pip install fastmcp
export KNOLO_MCP_CONFIG=/absolute/knolo-mcp.json
python examples/fastmcp-python/knolo_fastmcp_client.py
```

## Offline smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/fastmcp-python/smoke.mjs
```

`smoke.mjs` runs completely offline against `examples/glama/demo.v5`, checks `initialize`, `tools/list`, `knolo_status`, `knolo_verify`, and `knolo_search`, verifies the audit receipt matches the pinned `sha256` and `stateRoot`, and confirms missing config paths fail closed.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [FastMCP (Python) integration](../../docs/integrations/fastmcp-python.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0
