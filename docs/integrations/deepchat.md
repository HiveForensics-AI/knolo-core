# DeepChat

[DeepChat](https://github.com/ThinkInAIXYZ/deepchat) is an open-source,
local-first desktop AI client with strong MCP support (stdio, SSE and
Streamable HTTP) and a built-in Node.js runtime, so `npx`-based MCP servers
run without a separate Node installation. Knolo plugs into it as a local
stdio MCP server over a pinned Knowledge Image; no API key is needed and
the server does not listen on a port.

## Setup

1. Prepare a Knolo MCP config (`knolo-mcp.json`) pointing at a pinned local
   Knowledge Image, as described in the
   [`@knolo/mcp` README](../../packages/mcp/README.md). Use agent id
   `deepchat` in the config and in the mount's `agents` list.
2. In DeepChat, open **Settings → MCP → Add Server** and add a stdio server
   named `knolo`:
   - Command: `npx`
   - Args: `-y @knolo/mcp@0.2.5 --config /absolute/knolo-mcp.json`
3. Replace `/absolute/knolo-mcp.json` with the absolute path from step 1.
   A missing or relative path fails closed.
4. Enable the server in a conversation and ask DeepChat to search the
   mounted image; `knolo_search` answers carry a `qr_` receipt id, and the
   receipt file is written to the config's `auditDir`.

The equivalent `mcpServers` JSON block lives in
[`examples/deepchat/mcp_config.json`](../../examples/deepchat/mcp_config.json)
for DeepChat's JSON import and one-click install flows.

If DeepChat's built-in runtime cannot resolve `npx` on your machine, set
the command to your system `npx` by absolute path. Node 20+ is required
for `@knolo/mcp`.

## Verify offline

From the repository root, after building `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/deepchat/smoke.mjs
```

The smoke test validates the shipped config, drives the workspace server
over stdio against the pinned `examples/glama` demo image
(`initialize`, `tools/list`, `knolo_status`, `knolo_search`), confirms a
`qr_` receipt is written, and confirms a missing config fails closed. It
does not call `npx` and does not contact the network.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify` and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify` and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.
