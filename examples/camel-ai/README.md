# CAMEL-AI

MCP server config for [CAMEL-AI](https://github.com/camel-ai/camel)
`MCPToolkit` and `MCPAgent`. The server runs locally over stdio and does not
call a model or read an API key. CAMEL-AI owns model execution and agent
orchestration.

## Configuration

Pass [`mcp_servers_config.json`](mcp_servers_config.json) to CAMEL-AI's
`MCPToolkit(config_path=...)` (or `MCPAgent.create(config_path=...)`):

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
      ],
      "transport": "stdio"
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at a pinned local Knowledge Image. A missing or relative path
fails closed. `npx` and Node 20+ must be on the `PATH` CAMEL-AI uses. The
server does not listen on a port and has no remote URL.

Example usage with `camel.toolkits.MCPToolkit`:

```python
import asyncio
from camel.toolkits import MCPToolkit


async def main() -> None:
    async with MCPToolkit(config_path="examples/camel-ai/mcp_servers_config.json") as toolkit:
        tools = toolkit.get_tools()
        # Pass tools to ChatAgent(model=..., tools=tools)


asyncio.run(main())
```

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
node examples/camel-ai/smoke.mjs
```

`smoke.mjs` parses and validates `mcp_servers_config.json` against CAMEL-AI
`MCPToolkit`'s `mcpServers` stdio schema (`transport: "stdio"`), translates
the parsed `command` and `args` to the local workspace `@knolo/mcp` binary,
mounts two pinned V5 Knowledge Images ([`examples/glama`](../glama/README.md)
and a temporary multi-agent fixture), drives `@knolo/mcp` over stdio through
`initialize`, `tools/list`, `knolo_status`, `knolo_verify`, `knolo_search`,
and `knolo_get`, confirms per-pack `qr_` receipts match hits, runs offline
`knolo receipt export`, `verify`, and `cite` (`knolo-verified-answer-v1`),
and confirms missing configs, relative `--config` paths, tampered `sha256` and
`stateRoot` pins, and unwritable `auditDir` fail closed. Python and CAMEL-AI
were not executed in this offline test; the smoke test does not call `npx`,
CAMEL-AI, a model, or the network.

## Related

- [CAMEL-AI integration](../../docs/integrations/camel-ai.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)
- [Portable receipt bundle guide](../../docs/guides/receipt-bundle.md)
- [Verified answer guide](../../docs/guides/verified-answer.md)

---

## License

Apache-2.0
