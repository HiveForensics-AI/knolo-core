# LiveKit Agents

LiveKit Agents can call the published Knolo MCP server over stdio using `livekit.agents.mcp.MCPServerStdio`. The Python example is [`examples/livekit_agents`](../../examples/livekit_agents/README.md). Knolo does not call a model and does not read an API key. An `AgentSession` run belongs to the host.

```bash
npx -y @knolo/mcp@0.2.5 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.5` is the npm release. A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller.

## What a search returns

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. Each hit carries an object id and the image state root. The offline smoke validates config parsing, lists the four tools, runs `knolo_verify`, searches for `enterprise refunds` against a fixture image, and calls `knolo_get` on the returned object id. Each kept term is a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped. The smoke does not call a model. It also points the server at an unwritable audit directory and checks that `knolo_search` returns `AUDIT_UNAVAILABLE`.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met. It does not mean a claim is proven.

The server does not call an LLM and does not hold model API keys.

## Run the offline smoke

Python 3.11 or newer and `livekit-agents[mcp]` 1.9.6:

```bash
python -m pip install -r examples/livekit_agents/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/livekit_agents/smoke.py
```

## Wire into an AgentSession

Pass `knolo_mcp_server()` from `examples/livekit_agents/server.py` to `AgentSession(mcp_servers=[...])` in your LiveKit Agents worker:

```python
from livekit.agents import AgentSession
from server import knolo_mcp_server

session = AgentSession(
    # llm=..., stt=..., tts=... owned by the host
    mcp_servers=[knolo_mcp_server()],
)
```

This repository does not publish a `knolo-livekit` package. LiveKit Agents talks to the MCP server over stdio. Server options are in the [`@knolo/mcp` README](../../packages/mcp/README.md).
