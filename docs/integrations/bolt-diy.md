# Bolt.diy

[Bolt.diy](https://github.com/stackblitz-labs/bolt.diy) can launch the published Knolo MCP server over stdio. The example is [`examples/bolt-diy/mcp_config.json`](../../examples/bolt-diy/mcp_config.json). Knolo does not call a model and does not read an API key. The host owns the model.

Open **Settings -> MCP** in Bolt.diy, paste the `mcpServers` object below into the configuration editor, and click **Save Configuration**:

```json
{
  "mcpServers": {
    "knolo": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Saving sends the JSON to `/api/mcp-update-config` and stores `mcp_settings` in browser `localStorage`. On the server side, `MCPService` validates `mcpServers.knolo` as a `stdio` entry (`type: "stdio"`, `command`, `args`, and no `url` field) and spawns the child process on the Bolt.diy Node host rather than inside the browser WebContainer.

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP config on the Bolt.diy server host that points at a pinned local Knowledge Image. On Windows hosts, pass a fully qualified path such as `C:\\knolo\\knolo-mcp.json`. A missing, invalid, or relative path fails closed before any tool call runs. `npx` and Node 20+ must be on the `PATH` the Bolt.diy server uses. `@knolo/mcp@0.2.6` is the npm release. The server does not listen on a port. There is no remote URL.

`MCPService` runs as a process-wide singleton on the Bolt.diy server, so every chat session on that instance shares one Knolo stdio process and uses the `agentId` configured in `knolo-mcp.json`.

A mount without a `kar` or `kite` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. A mount with a `kite` block also exposes `knolo_kite_evaluate` and `knolo_kite_verify`. Pins, policy, and `auditDir` stay in the config file. Tool arguments cannot set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. Each hit carries an object id and the image state root. Each kept term is a whole word, and unquoted stopwords or terms shorter than 3 characters are dropped.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model. An unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

## Docker

When Bolt.diy runs inside a container, `npx` and Node 20+ must be installed in that container image. Mount `knolo-mcp.json`, the pinned Knowledge Image, `policyPath`, and a writable `auditDir` into the container, and set `--config` plus every path inside `knolo-mcp.json` to those in-container absolute paths. A host path that does not exist inside the container fails closed.

## Smoke test

To run the offline smoke test from a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/bolt-diy/smoke.mjs
```

Server configuration is documented in the [`@knolo/mcp` README](../../packages/mcp/README.md).
