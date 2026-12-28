# Flowise

This example connects Flowise to a pinned Knolo V5 Knowledge Image through the published `@knolo/mcp@0.2.4` package. Flowise runs the model; Knolo provides read-only MCP tools over stdio. Knolo does not call a model or require an API key.

## Import the flow

1. Install Flowise on the machine that will run the flow. Node.js must also be available to that host.
2. Create a Knolo MCP config whose image, policy, and audit paths are absolute paths.
3. Import [flow.json](./flow.json) into Flowise.
4. Open the **Custom MCP** node and replace `/absolute/path/to/knolo-mcp.json` with the absolute path to your config file.
5. Connect the Custom MCP node to the Tool Agent as shown in the exported flow.
6. Select and configure a model in Flowise. The exported example intentionally leaves the model empty.

The Custom MCP server command is:

```json
{
  "command": "npx",
  "args": ["-y", "@knolo/mcp@0.2.4", "--config", "/absolute/path/to/knolo-mcp.json"]
}
```

Leave `mcpActions` empty to expose the tools provided by the mount. A mount without a KAR graph exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.

A search writes a query receipt before returning results. The receipt ID and state root help identify the exact result. A receipt is an integrity check; it does not prove that a claim is true. Verification checks the pinned image and policy. An unwritable audit directory fails closed with `AUDIT_UNAVAILABLE`.

## Run the offline smoke

The smoke does not install or launch Flowise and does not call a model. It checks the exported Flowise node and edge structure, then starts the local MCP server against a temporary fixture and exercises its tools.

From the repository root, after building the workspaces:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node --test examples/flowise/smoke.mjs
```

The fixture is created by the existing `examples/google_adk_python/prepare-fixture.mjs` helper. The smoke uses the local server entry point by default, so it does not need to download the npm package. Set `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` only if you need to override that launch command.

---

## License

Apache-2.0
