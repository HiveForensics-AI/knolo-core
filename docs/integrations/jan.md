# Jan

Jan Desktop and Jan Agent CLI can launch the published Knolo MCP server over
stdio from their shared `mcp_config.json`. The example config is
[`examples/jan/mcp_config.json`](../../examples/jan/mcp_config.json). Knolo
does not call a model and does not read an API key. Jan owns the local or
remote model.

## Configuration

Merge the `mcpServers.knolo` block into Jan's `mcp_config.json` inside your Jan
data folder (overrideable with `JAN_DATA_FOLDER`):

- **macOS:** `~/Library/Application Support/Jan/data/mcp_config.json`
- **Linux:** `~/.local/share/Jan/data/mcp_config.json`
- **Windows:** `%APPDATA%\Jan\data\mcp_config.json`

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

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP config
that points at a pinned local Knowledge Image. A missing or relative path fails
closed. `npx` and Node 20+ must be on the `PATH` Jan uses. `@knolo/mcp@0.2.5`
is the npm release. The server does not listen on a port. There is no remote
URL.

### Host-specific settings

- **`active: true`:** Jan checks each entry's boolean `active` flag before
  auto-connecting at startup. Servers added through `jan cli mcp add` start
  inactive until enabled in `/mcp` or Jan Desktop's MCP settings.
- **First-run timeout:** Jan's default `mcpSettings.toolCallTimeoutSeconds` is
  `30`. On a cold machine where `npx` downloads `@knolo/mcp@0.2.5` for the
  first time, raise `toolCallTimeoutSeconds` (for example to `60`) or pre-cache
  the package with `npx -y @knolo/mcp@0.2.5 --help`.
- **Project tool policy:** In Jan Agent CLI, you can restrict a workspace to
  Knolo's read-only tools in `agent.toml`:

  ```toml
  [tools]
  default = "deny"
  allow = ["knolo"]
  ```

- **Environment isolation:** Jan strips its own gateway credentials before
  spawning stdio MCP servers. Knolo does not need any API key or network access
  at query time.

## Exposed tools and receipts

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the Knolo config file. Tool arguments
cannot set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Export, verify, and cite that receipt offline with
[`knolo receipt`](../guides/receipt-bundle.md):

```bash
knolo receipt export <receipt-id> --config /absolute/knolo-mcp.json --out answer.receipt.json
knolo receipt verify answer.receipt.json --pack /absolute/pack.v5
knolo receipt cite answer.receipt.json --pack /absolute/pack.v5
```

A receipt is an integrity check. It does not mean a claim is proven.
`SATISFIED` means evidence requirements were met when that record was written.

## Verify offline

From the repository root after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/jan/smoke.mjs
```

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md).
