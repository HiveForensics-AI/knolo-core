# Letta Agent SDK

Session-scoped MCP server configuration for the
[Letta Agent SDK](https://docs.letta.com/agent-sdk/mcp) (`@letta-ai/letta-agent-sdk@0.8.123`).
`@knolo/mcp@0.2.7` runs over stdio and does not call a model or read a model
API key. The host owns Letta credentials, memory blocks, and agent runs.

## Configuration

Pass `mcpServers.knolo` into a Letta Agent SDK session (see
[`mcp-servers.json`](mcp-servers.json) and [`session.mjs`](session.mjs)):

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.7",
        "--config",
        "/absolute/knolo-mcp.json"
      ]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your local
`knolo-mcp.json` pointing at a pinned Knowledge Image. A missing or relative
config path fails closed. `npx` and Node 20+ (Node 22.19+ when using
`@letta-ai/letta-agent-sdk@0.8.123`) must be on `PATH`. The server does not
listen on a port.

## Memory blocks vs. Knolo receipts

Letta memory blocks are mutable working state owned by the agent across turns.
Knolo mounts a read-only, SHA-256-pinned Knowledge Image and writes an
`openclaw-knolo-query-v1` (`qr_`) receipt for each search. Store the receipt id
and pinned `stateRoot` alongside any summary written into Letta memory so later
turns or external auditors can trace which pinned image supplied the excerpt.

A receipt is an integrity check. It does not mean a claim is proven.

## Smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node --test examples/letta/smoke.mjs
```

Because a live Letta Agent SDK session requires a configured Letta backend and
model credentials, `smoke.mjs` runs offline without `@letta-ai/letta-agent-sdk`
installed: it validates `mcp-servers.json` and `session.mjs`, then drives the
workspace `@knolo/mcp` server over stdio against the pinned demo image in
[`examples/glama`](../glama/README.md). It verifies `initialize`, `tools/list`
(4 core tools, 0 graph tools), `knolo_status`, `knolo_search`, `knolo_get`,
`knolo_verify`, on-disk `qr_` receipt creation, unwritable `auditDir`
(`AUDIT_UNAVAILABLE`), and fail-closed rejection on missing config, relative
config, tampered `sha256`, tampered `stateRoot`, and tampered image bytes
(`IMAGE_INVALID`).

## Optional live Letta session

In a host project with `@letta-ai/letta-agent-sdk@0.8.123` installed:

```bash
export KNOLO_MCP_CONFIG=/absolute/knolo-mcp.json
export LETTA_API_KEY=...
export LETTA_AGENT_ID=agent-...
node examples/letta/session.mjs "What is the enterprise refund window?"
```

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

## Related

- [Letta Agent SDK integration](../../docs/integrations/letta.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## License

Apache-2.0
