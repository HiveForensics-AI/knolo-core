# mcp-agent

mcp-agent can call the published Knolo MCP server over stdio. The Python
example is [`examples/mcp_agent`](../../examples/mcp_agent/README.md).
mcp-agent manages the lifecycle of MCP server connections from its config
(`mcp.servers` in `mcp_agent.config.yaml`), so the Knolo server plugs in as
one entry. Knolo does not call a model and does not read an API key. An agent
run belongs to the host.

```bash
npx -y @knolo/mcp@0.2.4 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.4` is the npm release. A mount without a `kar` block exposes
`knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with
a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and
`knolo_cortex_verify`. Pins, policy, and the audit directory stay in the
config file. Tool arguments cannot set the caller.

`examples/mcp_agent/mcp_agent.config.yaml` declares the `knolo` server with the
published command. `examples/mcp_agent/mcp_agent_app.py` builds an
`mcp_agent.agents.agent.Agent` with `server_names=["knolo"]`, and shows
`MCPAggregator(server_names=[...])` for listing tools directly.
The application starts the configured server and prints its tool names.
The host test calls `knolo_knolo_search` through the agent. The host
prefixes the tool name with the server name and an underscore.

`npx` needs Node on the host. The config path stays on the argument list. It
is not an environment variable.

## What a search returns

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an object id and the image state root. The offline
smoke checks the published pin, lists the four tools, and runs one search for
`enterprise refunds` against a fixture image. Each kept term is a whole word.
Unquoted stopwords and terms shorter than 3 characters are dropped. The smoke
does not call a model and does not start mcp-agent.

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root. A
policy denial returns `ACCESS_DENIED`. An unwritable audit directory returns
`AUDIT_UNAVAILABLE` and no hits.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the
plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model.

## Python

The standalone SDK smoke uses MCP 2.3.0. Install its dependencies in a
dedicated Python environment:

```bash
python -m pip install -r examples/mcp_agent/requirements.txt
```

For the host application, use a separate environment with
`examples/mcp_agent/requirements-host.txt`. This installs mcp-agent 0.2.6
with the compatible MCP 1.30.0 SDK. After building the two workspaces below,
run `python examples/mcp_agent/host_smoke.py` from the repository root.
It checks the sample YAML, starts the app with a local fixture and verifies
the search result against the receipt written to the temporary audit directory.

Build a fixture from this repository, or point `KNOLO_MCP_CONFIG` at an image
you already pinned:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
```

Continuous integration starts `packages/mcp/bin/knolo-mcp.mjs` with Node so
the job does not depend on a registry fetch of Knolo. Set `KNOLO_MCP_COMMAND`
and `KNOLO_MCP_ARGS` for that path. The default command is `npx` with
`@knolo/mcp@0.2.4`. The smoke runs on Python 3.12. The Node half of that job
stays on Node 20.

The smoke `examples/mcp_agent/mcp_agent_smoke.py` uses `Client` with
`StdioServerParameters` from `mcp` 2.3.0. `list_tools` lists the tools, and
`call_tool` runs `knolo_search`. The smoke does not import mcp-agent, so the
CI job does not install it.

This repository does not publish an mcp-agent toolkit. PyPI `knolo` 5.5.1 has
no KAR. This tree's `knolo` package is 5.6.0. It evaluates public KAR V5 and
replays a KITE certificate.

Server configuration is documented in the [`@knolo/mcp` README](../../packages/mcp/README.md).
