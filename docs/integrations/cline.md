# Cline

Cline can run the published Knolo MCP server over local stdio. The example
configuration is [`examples/cline/mcp_config.json`](../../examples/cline/mcp_config.json).
Knolo does not call a model or require an API key; the host owns the model.

Open Cline's **MCP Servers** view and choose **Configure MCP Servers**. Add
the example's `mcpServers.knolo` entry to the JSON file, preserving any
servers already configured:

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

Replace `/absolute/knolo-mcp.json` with the absolute path to a Knolo MCP
config that pins a local Knowledge Image. The Cline extension host must be
able to read both that config and the image. `npx` and Node 20+ must be on
its `PATH`. The server runs over stdio; it does not expose a remote URL or
listen on a port.

A mount without `kar` exposes `knolo_search`, `knolo_get`, `knolo_verify`,
and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Image
pins, policy, and audit directory are fixed in the server config, not tool
arguments. Search writes a receipt before returning hits. A receipt is an
integrity check, not proof that a claim is true.

To run the offline smoke test from a repository checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/cline/smoke.mjs
```

It exercises the workspace MCP server over stdio against a pinned fixture,
checks the core tools and receipt creation, and verifies fail-closed behavior
for a missing config. It does not launch Cline or contact the network.

See the [`@knolo/mcp` README](../../packages/mcp/README.md) for the server
configuration format.
