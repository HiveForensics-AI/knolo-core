# DSPy

DSPy can call the published Knolo MCP server over stdio. The Python example is
[`examples/dspy`](../../examples/dspy/README.md). Knolo does not call a model
and does not read an API key. Configuring `dspy.LM(...)` and running a
`dspy.ReAct` program belong to the host.

```bash
npx -y @knolo/mcp@0.2.7 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.7` is the npm release. Replace `/absolute/knolo-mcp.json` with
the absolute path to a Knolo MCP config pointing at a pinned local Knowledge
Image. A missing or relative config path fails closed before the server accepts
requests. A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments cannot
set the caller, the image, or the policy.

## Stdio client, tool wrapping, and session cleanup

`examples/dspy/server.py` configures `mcp.StdioServerParameters` and wraps
discovered tools with `dspy.Tool.from_mcp_tool(session, tool)`:

```python
from mcp import ClientSession
from mcp.client.stdio import stdio_client
import dspy
import server

async with stdio_client(server.server_parameters(config)) as (read, write):
    async with ClientSession(read, write) as session:
        await session.initialize()
        listed = await session.list_tools()
        tools = [dspy.Tool.from_mcp_tool(session, t) for t in listed.tools]
```

Keep all tool calls and `dspy.ReAct` executions inside both `async with`
blocks so the `ClientSession` and stdio transport close cleanly when the block
exits. To expose only a narrower subset of tools (for example `knolo_search`
and `knolo_get`), pass `allowed_tools=server.NARROW_TOOLS` to
`server.wrap_mcp_tools`.

## What a search returns

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root. Search keeps each
remaining term as a whole word; unquoted stopwords and terms shorter than 3
characters are dropped.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the
plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits. A tampered
`sha256`, tampered `stateRoot`, or modified image file fails closed with
`IMAGE_INVALID`.

## Python and offline smoke tests

Python 3.10 or newer with pinned `dspy==3.5.1` and `mcp==1.29.0`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
python -m pip install -r examples/dspy/requirements.txt
python examples/dspy/smoke.py
node --test examples/dspy/smoke.mjs
```

Continuous integration can also run `examples/dspy/smoke.py` against a
generated fixture and local server binary without a registry fetch:

```bash
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/dspy/smoke.py
```

The smoke tests do not call a language model. `examples/dspy/agent.py` keeps
the optional `dspy.ReAct` run separate for hosts that supply `DSPY_MODEL` and
provider credentials.

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). DSPy MCP documentation is
at https://dspy.ai/tutorials/mcp/.
