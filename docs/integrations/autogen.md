# AutoGen / AG2

AutoGen (`autogen-ext[mcp]`) can load Knolo's stdio MCP tools (`@knolo/mcp@0.2.4`)
for a pinned Knolo V5 Knowledge Image via `StdioServerParams` and
`mcp_server_tools`. Knolo does not call a model and does not read an API key.

## Configuration

The helper in [`examples/autogen/server.py`](../../examples/autogen/server.py)
builds `StdioServerParams`:

```python
from autogen_ext.tools.mcp import StdioServerParams, mcp_server_tools

params = StdioServerParams(
    command="npx",
    args=["-y", "@knolo/mcp@0.2.4", "--config", "/absolute/knolo-mcp.json"],
    read_timeout_seconds=60,
)
tools = await mcp_server_tools(params)
```

Without a `kar` block, the tools are `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Verification checks the image pin and
policy; a receipt is an integrity check and does not mean a claim is proven.

## Run the offline smoke

From the repository root, with `@knolo/core` and `@knolo/mcp` built:

```bash
python -m pip install -r examples/autogen/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/autogen/smoke.py
```

The smoke verifies the pin, searches, reads the cited object, checks
`AUDIT_UNAVAILABLE` on an unwritable audit directory, and makes no model call.
