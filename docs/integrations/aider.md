# Aider

Mount a pinned Knolo Knowledge Image in Aider (0.73+ MCP client, stdio,
local-first, no hosted vector database).

1. Build or download a Knowledge Image and pin it in a `knolo-mcp.json`
   (see the [`@knolo/mcp` README](../../packages/mcp/README.md)).
2. Copy [`examples/aider/.aider.conf.yml`](../../examples/aider/.aider.conf.yml)
   to your project root and replace `/absolute/knolo-mcp.json`, or pass
   `--mcp-server "npx -y @knolo/mcp@0.2.4 --config /absolute/knolo-mcp.json"`.
3. Ask Aider to use `knolo_search`; answers can cite the `qr_` receipt the
   server writes to `auditDir`.

Offline verification: `node examples/aider/smoke.mjs` after building
`@knolo/core` and `@knolo/mcp`. A receipt is an integrity check; it does
not mean a claim is proven.
