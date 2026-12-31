# Inngest AgentKit + Knolo MCP

Offline stdio MCP integration example for
[Inngest AgentKit](https://github.com/inngest/agent-kit) (`@inngest/agent-kit`)
against a pinned Knolo V5 Knowledge Image via `@knolo/mcp@0.2.5`.

- `server.ts` builds the `MCP.Server` stdio descriptor and `createAgent` setup
  without opening a network port or calling a model.
- `smoke.ts` runs two local stdio MCP sessions:
  1. Lists the exposed tools (`knolo_get`, `knolo_search`, `knolo_status`,
     `knolo_verify`), runs `knolo_search`, and verifies the
     `openclaw-knolo-query-v1` receipt written to `auditDir`.
  2. Opens a second AgentKit session, verifies the pinned image via
     `knolo_verify`, and checks exact vs. edited quotes with `knolo_get`.

## Run the offline smoke test

Use a local fixture where the query `enterprise refunds` returns one
passage containing `Annual enterprise refunds`. For example, use a single
synthetic note with the text “Annual enterprise refunds require review
within 30 days.” The smoke changes the duration when present and otherwise
changes the required word “Annual” to “Monthly”.

```bash
npm ci --prefix examples/inngest-agent-kit
KNOLO_MCP_CONFIG=/absolute/path/to/knolo-mcp.json \
  npm run --prefix examples/inngest-agent-kit smoke
```

To run against the local monorepo `@knolo/mcp` build instead of `npx`:

```bash
KNOLO_MCP_COMMAND=node \
KNOLO_MCP_ARGS='["/absolute/path/to/packages/mcp/bin/knolo-mcp.mjs"]' \
KNOLO_MCP_CONFIG=/absolute/path/to/knolo-mcp.json \
  npm run --prefix examples/inngest-agent-kit smoke
```

See [`docs/integrations/inngest-agent-kit.md`](../../docs/integrations/inngest-agent-kit.md)
for full integration details.
