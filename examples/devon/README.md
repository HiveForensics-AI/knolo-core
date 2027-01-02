# Devon

MCP server config for [Devon](https://github.com/entropy-research/Devon). The server runs strictly over stdio and does not need an API key.

## Configuration

Add the Knolo MCP server from [`mcp.json`](mcp.json), replacing `/absolute/knolo-mcp.json` with the absolute path to your pinned local Knolo MCP config. A missing or relative path fails closed. The server does not listen on a port.

## Smoke test

``bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/devon/smoke.mjs
``

A receipt is an integrity check. It does not mean a claim is proven.

## License

Apache-2.0