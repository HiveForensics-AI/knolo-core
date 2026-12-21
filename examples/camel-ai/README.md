# CAMEL-AI

Connect a [CAMEL-AI](https://docs.camel-ai.org/) `ChatAgent` to a pinned, read-only Knolo V5 Knowledge Image through `MCPToolkit` and `@knolo/mcp@0.2.5` over stdio. Knolo does not call a model, does not listen on a port, and does not read an API key; the host owns the model.

## Configuration

CAMEL-AI's `MCPToolkit` accepts a standard `mcpServers` JSON config file. The sample is [`mcp_servers.json`](mcp_servers.json):

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with the absolute path to your local Knolo MCP config pointing at a pinned Knowledge Image (on Windows, use an absolute path such as `C:\\path\\to\\knolo-mcp.json`). Missing or relative `--config` paths fail closed. `npx` and Node.js 20+ must be on `PATH`.

## Using with CAMEL-AI `MCPToolkit`

Install CAMEL-AI with your preferred model provider (for example `pip install camel-ai`) and configure a model via `ModelFactory` (or CAMEL-AI's default environment variables such as `OPENAI_API_KEY` for your chosen provider — Knolo itself needs no API key).

In async Python code, call `await agent.astep(...)` (`agent.step(...)` is synchronous):

```python
import asyncio
from camel.agents import ChatAgent
from camel.toolkits.mcp_toolkit import MCPToolkit


async def main():
    async with MCPToolkit(config_path="examples/camel-ai/mcp_servers.json") as toolkit:
        agent = ChatAgent(
            tools=toolkit.get_tools(),
            system_message="Answer strictly from verified Knolo excerpts and cite receipt IDs.",
        )
        response = await agent.astep("Search the mounted pack for enterprise refunds.")
        print(response.msgs[0].content)


if __name__ == "__main__":
    asyncio.run(main())
```

*(Note: on Windows, verify that your Python MCP launcher resolves `npx.cmd` properly when using `"command": "npx"`, or pass the absolute path to your Node binary and `knolo-mcp.mjs` if paths contain spaces.)*

## Prerequisites (clean checkout)

The offline smoke test launches the workspace `@knolo/mcp` and `@knolo/cli` binaries from `dist/`:

```bash
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
npm run build --workspace @knolo/cli
```

## Offline smoke test

**Honest scope note:** `smoke.mjs` runs strictly offline with Node.js (zero model calls, zero network, and **without** installing the Python `camel-ai` package or invoking `npx`). It validates the `mcp_servers.json` schema, confirms missing and relative `--config` paths exit with a non-zero integer status, drives the workspace `@knolo/mcp` stdio server against the pinned demo image in [`examples/glama`](../glama/README.md), checks `initialize`, `tools/list`, `knolo_status`, `knolo_verify`, and `knolo_search` (asserting non-empty `hits` and a matching `qr_` receipt file in `auditDir`), and replays `knolo receipt export --redact` + `knolo receipt verify --pack`. It is **not** run by the root `npm test` script; run it directly:

Bash / POSIX:
```bash
node --test examples/camel-ai/smoke.mjs
```

PowerShell (Windows):
```powershell
node --test examples/camel-ai/smoke.mjs
```

You can also invoke it directly as `node examples/camel-ai/smoke.mjs`.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is a record-and-replay integrity check against the pinned image digest and policy. It does not mean a claim is proven.

## Related

- [CAMEL-AI integration doc](../../docs/integrations/camel-ai.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
