# Cline

This example configures Cline to start the published Knolo MCP server over local stdio. It does not use an API key, a remote URL, or a hosted vector database.

Import cline_mcp_settings.json in Cline's MCP Servers panel, or copy its mcpServers.knolo entry into the Cline MCP settings. Replace /absolute/knolo-mcp.json with an absolute path to a local Knolo config that mounts a pinned Knowledge Image. The path must be absolute; the server fails closed when the config is missing or relative.

    {
      "mcpServers": {
        "knolo": {
          "command": "npx",
          "args": ["-y", "@knolo/mcp@0.2.7", "--config", "/absolute/knolo-mcp.json"]
        }
      }
    }

Node 20+ and npx must be available to Cline. The host owns the model. Without a kar block the server exposes knolo_search, knolo_get, knolo_verify, and knolo_status. A search writes a portable receipt before returning hits; a receipt is an integrity check and does not prove a claim.

## Offline smoke test

From a checkout after building the local packages:

    npm run build --workspace @knolo/core
    npm run build --workspace @knolo/mcp
    node examples/cline/smoke.mjs

The smoke test validates the Cline config, runs the local MCP server against the pinned examples/glama image, checks initialize, tools/list, knolo_status, and knolo_search, checks that a qr_ receipt is written, and confirms a missing config fails closed. It does not call npx, a live model, or the network.

License: Apache-2.0

