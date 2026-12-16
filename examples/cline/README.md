# Cline

MCP server config for [Cline](https://cline.bot). Knolo runs over stdio, needs
no API key, and does not call a model; Cline launches it with `npx`.

## Configuration

Add a stdio server in Cline's MCP settings using [`mcp.json`](mcp.json):

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to a Knolo MCP config
pointing at a pinned local Knowledge Image. A missing or invalid config fails
closed; `npx` and Node 20+ must be on the PATH Cline uses.

## Smoke test

```sh
node examples/cline/smoke.mjs
```

The offline smoke test validates the JSON config, runs the workspace
`@knolo/mcp` server over stdio against the pinned `examples/glama` image,
checks `initialize`, `tools/list`, `knolo_status`, `knolo_search` + receipt
creation, and confirms a missing config fails closed.

## What the host sees

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. A receipt
is an integrity check, not proof that a claim is true.
