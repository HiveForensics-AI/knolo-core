# strands_agents

One [Strands Agents](https://strandsagents.com/latest/documentation/docs/user-guide/concepts/tools/mcp-tools/) process reads a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.5`. The server is stdio only. The host owns the model. This example does not call one, and it does not read an API key.

`MCPClient` starts `knolo-mcp` through `mcp.client.stdio.stdio_client` with `StdioServerParameters` and registers directly on a Strands `Agent(tools=[client])`. Entering `with Agent(...) as agent:` connects the stdio server, loads the tool schemas into Strands' tool registry, and closes the subprocess on exit. The command and argument list are passed separately, so a path that contains spaces stays one argument.

A search returns hits and an `openclaw-knolo-query-v1` receipt id. The fixture has no pinned graph, so the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Passing `allowed_tools=["knolo_get", "knolo_search"]` and `prefix="policy"` scopes registration to `policy_knolo_get` and `policy_knolo_search`.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met. A receipt is an integrity check. It does not mean a claim is proven.

Search keeps each remaining term as a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped.

## Attach Knolo to a Strands Agent

```python
from pathlib import Path
from strands import Agent
from server import mcp_client

config = Path("/absolute/path/to/knolo-mcp.json")
with Agent(tools=[mcp_client(config)]) as agent:
    response = agent("Search the support policy for enterprise refunds and cite imageId, objectId, and stateRoot.")
```

## Run the offline smoke

From the repository root, with `@knolo/core` and `@knolo/mcp` already built. Python 3.10 or newer:

```bash
python -m pip install -r examples/strands_agents/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/strands_agents/smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to start the published server instead:

```bash
npx -y @knolo/mcp@0.2.5 --config "$KNOLO_MCP_CONFIG"
```

The smoke registers the MCP client on a Strands `Agent` backed by a stub model that fails if inference is ever called, checks that the four base tools are registered and the graph tools are absent, searches for `enterprise refunds`, reads back the matched chunk with `knolo_get`, and verifies the pinned image with `knolo_verify`. It then checks narrow prefixed registration (`policy_knolo_get`, `policy_knolo_search`) and verifies that an unwritable audit directory fails closed with `AUDIT_UNAVAILABLE`.

The integration page is [docs/integrations/strands-agents.md](../../docs/integrations/strands-agents.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
