# battle-training-mcp

Zero-dependency Node.js example (mirroring `examples/mcp-stdio-client/`) that connects over Streamable HTTP MCP (`2025-03-26`) to the public read-only [`battle.training`](https://battle.training) MCP endpoint (`https://api.battle.training/mcp`) and produces a deterministic Markdown snapshot ready to ingest into a Knolo Knowledge Image.

No `Authorization` header or API key is sent, so only public read-only tools are accessible.

## Run offline unit tests

```bash
node --test examples/battle-training-mcp/smoke.test.mjs
```

## Run live smoke against `https://api.battle.training/mcp`

```bash
node examples/battle-training-mcp/smoke.mjs
```
