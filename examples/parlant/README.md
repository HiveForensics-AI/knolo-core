# Parlant

MCP server config and Python stdio tool bridge for
[Parlant](https://github.com/emcie-co/parlant). Knolo runs locally over stdio,
never calls a model, and never reads an API key. Parlant owns the LLM runtime
and behavioral guidelines while Knolo enforces pinned, read-only retrieval with
verifiable query receipts.

## Configuration

Use [`mcp.json`](mcp.json) to declare the pinned Knolo MCP server:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.6",
        "--config",
        "/absolute/knolo-mcp.json"
      ]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with an absolute path to your local
`knolo-mcp.json` pinning the Knowledge Image (`sha256`, `stateRoot`),
`policyPath`, and `auditDir`. A missing or relative path fails closed.

## Parlant tool and guideline wiring

[`tool_bridge.py`](tool_bridge.py) provides:

- `KnoloStdioMcpClient`: a zero-dependency Python JSON-RPC 2.0 stdio client for
  `@knolo/mcp`.
- `register_parlant_knolo_tools(config_path)`: wraps `knolo_search` and
  `knolo_get` as Parlant `@p.tool` functions alongside a guideline template
  instructing the agent to query pinned knowledge and capture `receiptId` and
  `stateRoot` before answering policy questions.

## Offline smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/parlant/smoke.mjs
```

`smoke.mjs` validates `mcp.json`, confirms fail-closed startup on both a missing
config and an unlisted `agentId`, mounts the pinned [`examples/glama`](../glama/README.md)
image through workspace `@knolo/mcp`, runs `initialize`, `tools/list`,
`knolo_status`, `knolo_verify`, `knolo_search`, and `knolo_get`, checks that a
`qr_` receipt file is written to `auditDir`, and exercises `tool_bridge.py` over
stdio when Python 3 is available. No network access or model credentials are
required.

## Security and integrity boundaries

- Pins, caller `agentId`, policy, and `auditDir` stay in `knolo-mcp.json`;
  Parlant tool arguments cannot override them.
- An unwritable `auditDir` fails closed with `AUDIT_UNAVAILABLE` and returns no
  hits.
- A receipt is an integrity check against the pinned image and policy root. It
  does not mean a claim is proven.

## Related

- [Parlant integration](../../docs/integrations/parlant.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## License

Apache-2.0
