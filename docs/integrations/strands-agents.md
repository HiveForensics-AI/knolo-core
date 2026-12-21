# Strands Agents

Strands Agents can call the published Knolo MCP server over stdio. The Python example is [`examples/strands_agents`](../../examples/strands_agents/README.md). Knolo does not call a model and does not read an API key. An agent run belongs to the host.

```bash
npx -y @knolo/mcp@0.2.5 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.5` is the npm release. A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller.

## What a search returns

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. Each hit carries an `imageId`, an `objectId`, and the image `stateRoot`. Each kept query term is matched as a whole word; unquoted stopwords and terms shorter than 3 characters are dropped.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model.

## Python usage

Install `strands-agents` 1.70.0 and `mcp` 2.3.0 (Python 3.10 or newer):

```bash
python -m pip install -r examples/strands_agents/requirements.txt
```

Pass `MCPClient` directly in `Agent(tools=[...])`. Entering `with Agent(...) as agent:` starts `knolo-mcp` over stdio, registers the exposed tools on the agent, and closes the subprocess on exit:

```python
from mcp import StdioServerParameters
from mcp.client.stdio import stdio_client
from strands import Agent
from strands.tools.mcp import MCPClient

params = StdioServerParameters(
    command="npx",
    args=["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"],
)

with Agent(tools=[MCPClient(lambda: stdio_client(params))]) as agent:
    response = agent(
        "Search the mounted policy for enterprise refunds and cite imageId, objectId, and stateRoot."
    )
```

To expose only read/search tools or mount multiple Knolo servers on one agent without tool-name collisions, pass `tool_filters` and `prefix` to `MCPClient` (wrapped by `mcp_client(..., allowed_tools=..., prefix=...)` in [`examples/strands_agents/server.py`](../../examples/strands_agents/server.py)):

```python
client = MCPClient(
    lambda: stdio_client(params),
    tool_filters={"allowed": ["knolo_search", "knolo_get"]},
    prefix="policy",
)
```

## Offline verification

Build a local fixture from this repository, or point `KNOLO_MCP_CONFIG` at an image you already pinned:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/strands_agents/smoke.py
```

Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to launch the published `@knolo/mcp@0.2.5` package with `npx`.

The offline smoke attaches `MCPClient` to a Strands `Agent` configured with a stub `Model` that raises if inference is ever called. It checks tool discovery (`knolo_get`, `knolo_search`, `knolo_status`, `knolo_verify` present; graph tools absent), invokes `agent.tool.knolo_search`, `agent.tool.knolo_get`, and `agent.tool.knolo_verify` through Strands' tool executor, checks narrow prefixed registration (`policy_knolo_get`, `policy_knolo_search`), and verifies that an unwritable `auditDir` fails closed with `AUDIT_UNAVAILABLE`.

This repository does not publish a separate Strands toolkit; Strands Agents connects to `@knolo/mcp` directly. Server configuration is documented in the [`@knolo/mcp` README](../../packages/mcp/README.md).
