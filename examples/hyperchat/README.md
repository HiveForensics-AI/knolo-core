# Knolo in HyperChat

[HyperChat's MCP settings](https://github.com/BigSweetPotatoStudio/HyperChat/blob/dev2/docs/guide/mcp.md) can start Knolo as a local stdio server. It provides read-only tools for a pinned Knowledge Image.

## Configure the server

1. Prepare a V5 image and a Knolo MCP config with the matching SHA-256 and state root. See the [MCP configuration guide](../../packages/mcp/README.md#config).
2. In HyperChat, add an MCP server named `knolo` with transport **stdio**.
3. Enter `npx -y @knolo/mcp@0.2.6` in HyperChat's combined command field.
4. In the environment settings, set `KNOLO_MCP_CONFIG` to the absolute path of your config file. Use the plain path as the value, without shell quotes. This keeps paths with spaces out of HyperChat's command field.
5. Save and enable the server. Its tools should include `knolo_status`, `knolo_search`, `knolo_get`, and `knolo_verify`.

[stdio.json](stdio.json) records the command, arguments, and environment entry separately for reference. It is not a HyperChat import file. Install Node.js 20+ and make sure HyperChat's backend can find `npx` on its PATH. The first `npx` launch may download the pinned npm package. Once launched, Knolo reads the mounted image locally and does not serve a network endpoint.

Use `knolo_status` to confirm the mount before searching. Point `auditDir` in the Knolo config to a writable directory. A search receipt verifies retrieval from the configured image, not the truth of a claim in the image.

## Verify

Check the example config without dependencies:

```bash
node examples/hyperchat/smoke.mjs --check-config
```

From a checkout with its workspace dependencies installed, build and test the local server:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/hyperchat/smoke.mjs
```

The smoke test starts the built server with only `KNOLO_MCP_CONFIG` to supply a config path containing spaces. It mounts the existing Glama demo, lists tools, performs a search and checks the receipt file. It also checks that a missing config fails closed. The test does not launch the HyperChat app, call a model, or download packages.

Apache-2.0.
