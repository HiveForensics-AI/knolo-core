# Raycast

Local stdio MCP server config for [Raycast](https://www.raycast.com) (Model
Context Protocol extension). The server runs locally over stdio and does not
call a model or read an API key. Raycast AI owns the model.

## Configuration

Open Raycast, run **Manage MCP Servers**, and select **Show Config File in
Finder** to open `mcp-config.json`. Merge the `mcpServers.knolo` entry from
[`mcp-config.json`](mcp-config.json) (or paste the block into **Install
Server**):

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.7", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. Ensure Node 20+ and `npx` are on Raycast's `PATH` (or use the
absolute path to `npx`, such as `/opt/homebrew/bin/npx` on macOS). The server
does not listen on a port and has no remote URL.

## Receipts and citations

`knolo_search` writes an `openclaw-knolo-query-v1` receipt (`qr_...`) per
searched mount before returning hits. To export, verify, and emit a
`knolo-verified-answer-v1` citation object offline:

```bash
npx -y @knolo/cli@6.2.14 receipt export <receipt-id> --config /absolute/knolo-mcp.json --out ./bundle.json
npx -y @knolo/cli@6.2.14 receipt verify ./bundle.json --pack /absolute/knowledge.v5
npx -y @knolo/cli@6.2.14 receipt cite ./bundle.json --pack /absolute/knowledge.v5
```

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the pinned image bytes, the state root, and the policy
root. An unwritable `auditDir` returns `AUDIT_UNAVAILABLE` and no hits.

## Smoke test

From the repository root, after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/raycast/smoke.mjs
```

`smoke.mjs` validates `mcp-config.json`, mounts two pinned V5 Knowledge Images
([`examples/glama`](../glama/README.md) and a temporary runbook fixture),
drives `@knolo/mcp` over stdio through `initialize`, `tools/list`,
`knolo_status`, `knolo_verify`, `knolo_search`, and `knolo_get`, confirms
per-pack `qr_` receipts match every hit, runs offline
`knolo receipt export`/`verify`/`cite` (`knolo-verified-answer-v1`), and
confirms missing configs, tampered pins, and unwritable `auditDir` fail closed.
It does not call `npx`, Raycast, a model, or the network.

## Related

- [Raycast integration](../../docs/integrations/raycast.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)
- [Portable receipt bundle guide](../../docs/guides/receipt-bundle.md)
- [Verified answer guide](../../docs/guides/verified-answer.md)

## License

Apache-2.0
