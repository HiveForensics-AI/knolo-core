# Swarms

[Swarms](https://github.com/kyegomez/swarms) can call the published Knolo MCP server over stdio through `MCPConnection` and `MCPManager` (or `Agent(..., mcp_config=...)`). The Python example is [`examples/swarms`](../../examples/swarms/README.md). Knolo does not call a model and does not read an API key.

```bash
npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.6` is the npm release. A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller.

## What a search returns

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. The offline smoke lists the four tools, searches for `enterprise refunds` against a pinned fixture image, verifies the `qr_` receipt on disk, and calls `knolo_verify` on the returned `imageId`. It also points the server at an unwritable audit directory and checks that `knolo_search` returns `AUDIT_UNAVAILABLE`, and checks that a mismatched image SHA-256 exits with `IMAGE_INVALID` before serving tools. The smoke does not call a model.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model.

## Install

Python 3.10 or newer and `swarms` 18.0.1:

```bash
python -m pip install -r examples/swarms/requirements.txt
```

Build a fixture from this repository, or point `KNOLO_MCP_CONFIG` at an image you already pinned:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
```

```python
from swarms import Agent
from swarms.schemas.mcp_schemas import MCPConnection

connection = MCPConnection(
    name="knolo",
    transport="stdio",
    command="npx",
    args=["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"],
)

agent = Agent(
    agent_name="knolo_reader",
    mcp_config=connection,
    model_name="...",
    max_loops=1,
)
```

Continuous integration can start `packages/mcp/bin/knolo-mcp.mjs` with Node so runs do not depend on a registry fetch of Knolo. Set `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` for that path. The default command is `npx` with `@knolo/mcp@0.2.6`.

Server configuration and receipt details are in the [`@knolo/mcp` README](../../packages/mcp/README.md).
