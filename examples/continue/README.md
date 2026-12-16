# Continue

MCP server config for [Continue](https://continue.dev). Knolo runs over stdio
and does not need an API key; the host owns the model.

## Configuration

Put [`knolo.yaml`](knolo.yaml) in `.continue/mcpServers/` at your workspace root,
or merge the `mcpServers` entry into `~/.continue/config.yaml`. MCP tools load
only in Continue agent mode.

```yaml
name: Knolo
version: 0.0.1
schema: v1
mcpServers:
  - name: Knolo
    type: stdio
    command: npx
    args:
      - "-y"
      - "@knolo/mcp@0.2.5"
      - "--config"
      - /absolute/knolo-mcp.json
```

Replace `/absolute/knolo-mcp.json` with an absolute path to a Knolo MCP config
pointing at a pinned local Knowledge Image. A missing or invalid config fails
closed; `npx` and Node must be on the PATH Continue uses.

## Smoke test

```sh
node examples/continue/smoke.mjs
```

The offline smoke test parses the YAML, validates the server block, runs the
workspace `@knolo/mcp` server over stdio against the pinned `examples/glama`
image, checks `initialize`, `tools/list`, `knolo_status`, `knolo_search` +
receipt creation, and confirms a missing config fails closed.
