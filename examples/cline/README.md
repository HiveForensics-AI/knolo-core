# Cline

Cline can launch the published Knolo MCP server over stdio. This example
provides the server entry for Cline's MCP settings. Knolo does not call a
model or need an API key; the host owns the model.

## Configure Cline

Open Cline's **MCP Servers** view and choose **Configure MCP Servers** to edit
the MCP settings JSON. Add the `knolo` entry from
[`mcp_config.json`](mcp_config.json), preserving any existing `mcpServers`
entries:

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
config that pins a local Knowledge Image. Cline starts the command on the
same machine as the extension host, so the config and image must be readable
there. `npx` and Node 20+ must be on that host's `PATH`. The server uses stdio
and does not listen on a port. No API key is needed.

## Offline smoke test

From the repository root, build the workspace server and run:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/cline/smoke.mjs
```

The test validates the sample config and exercises the local MCP server over
stdio against the pinned demo image: initialize, list tools, check status,
search, and verify a receipt was written. It also checks that a missing
server config fails closed. It does not launch Cline, run `npx`, or access the
network.

## Tools and trust boundary

Without a `kar` block the server exposes `knolo_get`, `knolo_search`,
`knolo_status`, and `knolo_verify`. A `kar` block additionally exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the local server config; MCP tool
arguments cannot select a different image or policy.

A receipt is an integrity check; it does not mean a claim is proven.

See [the Cline integration guide](../../docs/integrations/cline.md) and the
[`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
