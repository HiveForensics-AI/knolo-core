# Agent Zero

MCP server config for [Agent Zero](https://github.com/frdel/agent-zero) acting
as an MCP client. The server runs locally over stdio and does not call a model
or read an API key. Agent Zero owns the chat and utility models.

## Configuration

In Agent Zero, open **Settings -> MCP/A2A -> External MCP Servers** and paste
the `mcpServers` JSON block from [`mcp-servers.json`](mcp-servers.json):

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
config pointing at a pinned local Knowledge Image inside the runtime
environment where Agent Zero spawns stdio subprocesses. A missing or relative
path fails closed. `npx` and Node 20+ must be on the `PATH` Agent Zero uses.
The server does not listen on a port and has no remote URL.

This configures Agent Zero as an MCP client invoking `@knolo/mcp@0.2.7` over
stdio. It is distinct from exposing Agent Zero itself as an MCP server to
other clients.

## Tools, receipts, and citations

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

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
node examples/agent-zero/smoke.mjs
```

`smoke.mjs` parses and validates `mcp-servers.json` against Agent Zero's
External MCP Servers `mcpServers` stdio shape, translates the parsed `command`
and `args` to the local workspace `@knolo/mcp` binary, mounts two pinned V5
Knowledge Images ([`examples/glama`](../glama/README.md) and a temporary
runbook fixture), drives `@knolo/mcp` over stdio through `initialize`,
`tools/list`, `knolo_status`, `knolo_verify`, `knolo_search`, and `knolo_get`,
confirms per-pack `qr_` receipts match hits, runs offline `knolo receipt
export`, `verify`, and `cite` (`knolo-verified-answer-v1`), and confirms
missing configs, relative `--config` paths, tampered `sha256` and `stateRoot`
pins, and unwritable `auditDir` fail closed. Live Agent Zero UI was not
executed in this offline test; the smoke test does not call `npx`, Agent Zero,
a model, or the network.

## Related

- [Agent Zero integration](../../docs/integrations/agent-zero.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)
- [Portable receipt bundle guide](../../docs/guides/receipt-bundle.md)
- [Verified answer guide](../../docs/guides/verified-answer.md)

---

## License

Apache-2.0
