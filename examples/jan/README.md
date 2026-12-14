# Jan Desktop & Jan Agent CLI

Local stdio configuration for [Jan](https://github.com/janhq/jan) (Jan Desktop
and Jan Agent CLI) launching `@knolo/mcp@0.2.5`.

Jan Desktop and Jan Agent CLI share the same `mcp_config.json` inside the Jan
data folder (overridable via `JAN_DATA_FOLDER`):

- **macOS:** `~/Library/Application Support/Jan/data/mcp_config.json`
- **Linux:** `~/.local/share/Jan/data/mcp_config.json`
- **Windows:** `%APPDATA%\Jan\data\mcp_config.json`

## Configure via `mcp_config.json`

Merge the `mcpServers.knolo` entry from [`mcp_config.json`](./mcp_config.json)
into your Jan `mcp_config.json` and replace `/absolute/knolo-mcp.json` with the
absolute path to your pinned Knolo MCP config:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.5",
        "--config",
        "/absolute/knolo-mcp.json"
      ],
      "env": {},
      "active": true
    }
  }
}
```

`"active": true` is required for Jan to connect the server automatically on
startup. Servers added through the CLI default to inactive until toggled on in
`/mcp` or Jan Desktop's MCP settings.

## Configure via Jan Agent CLI

You can also register the server headlessly and enable it from `/mcp`:

```bash
jan cli mcp add knolo \
  --command npx \
  --arg -y \
  --arg @knolo/mcp@0.2.5 \
  --arg --config \
  --arg /absolute/knolo-mcp.json
```

To lock a Jan Agent project down to local verified Knolo evidence only, set a
deny-by-default tool policy in `agent.toml`:

```toml
[tools]
default = "deny"
allow = ["knolo"]
```

## Run the offline smoke test

From the repository root after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/jan/smoke.mjs
```

The smoke script validates `examples/jan/mcp_config.json` against Jan's
`extract_command_args` / `extract_active_status` contract, runs the workspace
`@knolo/mcp` server over stdio against `examples/glama/demo.v5`, verifies tool
discovery (`knolo_search`, `knolo_get`, `knolo_verify`, `knolo_status`), checks
`knolo receipt export`, `knolo receipt verify`, and `knolo receipt cite`, and
confirms missing configs and tampered bundles fail closed.

See [`docs/integrations/jan.md`](../../docs/integrations/jan.md) for the full
integration notes and [`packages/mcp/README.md`](../../packages/mcp/README.md)
for Knolo MCP config details.
