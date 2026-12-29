# AutoGen Python reader

An AutoGen AssistantAgent can search, retrieve and verify a pinned Knolo V5
image over a local stdio MCP connection. The host supplies the model client.
The example refuses a tool list other than the four read-only reader tools.
Use only a trusted server command and config. A receipt checks integrity and
policy, and does not prove that a claim is true.

## Offline smoke

From the repository root, with Node.js and the Knolo workspace dependencies
and builds already available, use a Python 3.11+ virtual environment:

```bash
python -m pip install -r examples/autogen/requirements.txt
export KNOLO_MCP_CONFIG="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/autogen/smoke.py
```

The shared fixture creates a temporary image, deny-default policy and audit
directory. The smoke lists tools, searches and retrieves a synthetic passage,
verifies the image, and runs an agent tool call with a replay client. It makes
no model API call. MCP 1.30.0 is pinned because AutoGen 0.7.5 imports an API
removed in MCP 2. The fixture path and server command can be set explicitly;
without command overrides the example uses npx with the pinned published
Knolo server, which may download packages.

## Use with a host model

```python
from autogen_ext.tools.mcp import McpWorkbench
from agent import build_agent, server_params

async with McpWorkbench(server_params=server_params()) as workbench:
    agent = await build_agent(host_model_client, workbench)
    result = await agent.run(task="Find the relevant passage.")
```

The caller owns the model client and its cost and data policy. Keep the
workbench open while the agent runs, then close the model client when done.
Do not point the config at private data for a public demo.

## License

Apache-2.0
