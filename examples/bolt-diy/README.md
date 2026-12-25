# Bolt.diy

MCP server config for [Bolt.diy](https://github.com/stackblitz-labs/bolt.diy). The server runs over stdio on the Bolt.diy server host and does not need an API key.

## Configuration

Open **Settings -> MCP** in Bolt.diy, paste the `mcpServers` JSON from [`mcp_config.json`](mcp_config.json), and click **Save Configuration**:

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

Replace `/absolute/knolo-mcp.json` with the absolute path to a Knolo MCP config that points at a pinned local Knowledge Image. Saving posts the JSON to `/api/mcp-update-config`, where `MCPService` spawns the `stdio` process on the Bolt.diy Node server rather than inside the browser WebContainer. The config file, the pinned image, `policyPath`, and `auditDir` must live on that server host, and `npx` plus Node 20+ must be on the `PATH` the Bolt.diy server uses.

A missing, unreadable, or relative config path fails closed before the MCP session starts. The server does not listen on a port, and `mcpServers.knolo` must not set `url` alongside `command`.

If Bolt.diy runs in Docker, mount `knolo-mcp.json`, the pinned Knowledge Image, `policyPath`, and a writable `auditDir` into the container and use those in-container absolute paths.

## Smoke test

From the repository root, after building `@knolo/core`, `@knolo/box`, and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
node examples/bolt-diy/smoke.mjs
```

`smoke.mjs` validates `mcp_config.json` against the Bolt.diy `stdio` server schema, builds and exports a small synthetic Apache-2.0 skills pack in an isolated temporary directory with `@knolo/box`, mounts the copied image with `@knolo/cli`, confirms that missing, relative, and tampered configs fail closed, drives `@knolo/mcp` over stdio through `initialize`, `tools/list`, `knolo_status`, `knolo_search`, `knolo_get`, and `knolo_verify`, and runs `knolo receipt export`, `knolo receipt verify`, and `knolo receipt cite` offline. It does not touch `~/.grok` or `~/.knolo`, does not call `npx`, and does not use the network.

## Tools

Without a `kar` or `kite` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Adding a `kite` block also exposes `knolo_kite_evaluate` and `knolo_kite_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Bolt.diy integration](../../docs/integrations/bolt-diy.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
