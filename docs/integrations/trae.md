# Trae

Mount a pinned Knolo Knowledge Image in Trae over MCP (stdio, local-first,
no API key, no hosted vector database).

1. Build or download a Knowledge Image and pin it in a `knolo-mcp.json`
   (see the [`@knolo/mcp` README](../../packages/mcp/README.md)).
2. Enable **Settings > MCP > Enable Project MCP** in Trae.
3. Copy [`examples/trae/.trae/mcp.json`](../../examples/trae/.trae/mcp.json)
   to `.trae/mcp.json` in your project and replace
   `/absolute/knolo-mcp.json` with the absolute path to your config.
4. Ask Trae to use `knolo_search`; answers can cite the `qr_` receipt the
   server writes to `auditDir`.

Offline verification: `node examples/trae/smoke.mjs` after building
`@knolo/core` and `@knolo/mcp`. A receipt is an integrity check; it does
not mean a claim is proven.
