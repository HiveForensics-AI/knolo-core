# Strands Agents SDK

The Strands Agents SDK can call the published Knolo MCP server over stdio. The TypeScript example is [`examples/strands_agents_js`](../../examples/strands_agents_js/README.md). The Python example is [`examples/strands_agents_python`](../../examples/strands_agents_python/README.md). Knolo does not call a model and does not read an API key.

```bash
npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.6` is the npm release. A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller.

## What a search returns

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. The offline smokes list the four tools, search for `enterprise refunds` against a pinned fixture image, verify the `qr_` receipt on disk, and call `knolo_verify` on the returned `imageId`. They also point the server at an unwritable audit directory and check that `knolo_search` returns `AUDIT_UNAVAILABLE`. The smokes do not call a model.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model.

## TypeScript

Node.js 22 or newer, `@strands-agents/sdk` 1.29.0, and `@modelcontextprotocol/client` 2.6.0:

```bash
npm ci --prefix examples/strands_agents_js
```

Build a fixture from this repository, or point `KNOLO_MCP_CONFIG` at an image you already pinned:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
```

```ts
import { Agent, McpClient } from '@strands-agents/sdk';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const client = new McpClient({
  transport: new StdioClientTransport({
    command: 'npx',
    args: ['-y', '@knolo/mcp@0.2.6', '--config', process.env.KNOLO_MCP_CONFIG!],
  }),
});

const agent = new Agent({ tools: [client] });
```

Continuous integration starts `packages/mcp/bin/knolo-mcp.mjs` with Node so the job does not depend on a registry fetch of Knolo. Set `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` for that path. The default command is `npx` with `@knolo/mcp@0.2.6`.

## Python

Python 3.12 (or 3.10+) and `strands-agents` 1.70.0:

```bash
python -m pip install -r examples/strands_agents_python/requirements.txt
```

```python
from mcp import StdioServerParameters, stdio_client
from strands import Agent
from strands.tools.mcp import MCPClient

client = MCPClient(
    lambda: stdio_client(
        StdioServerParameters(
            command="npx",
            args=["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"],
        )
    )
)

agent = Agent(tools=[client])
```

Server configuration and receipt details are in the [`@knolo/mcp` README](../../packages/mcp/README.md).
