# mcp_agent

One [mcp-agent](https://docs.mcp-agent.com) application reads a pinned Knolo
V5 Knowledge Image through `@knolo/mcp@0.2.4`. mcp-agent manages the
lifecycle of MCP server connections from its config (`mcp.servers` in
`mcp_agent.config.yaml`), so the Knolo stdio server plugs in as one entry. The
host owns the model. This example does not call one on import, and it does not
read an API key at import time.

`mcp_agent_app.py` builds an `mcp_agent.agents.agent.Agent` with
`server_names=["knolo"]`, and shows `MCPAggregator.create(server_names=[...])`
for listing tools directly. `mcp_agent.config.yaml` declares the `knolo`
server with the published command. The smoke uses the MCP Python SDK directly,
so it needs no model and no API key. The fixture has no pinned graph, so the
server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and
`knolo_status`.

Verification checks the image pin and policy. It does not decide that a claim
is true. `SATISFIED`, on the KAR tools, means evidence requirements were met.
A receipt is an integrity check. It does not mean a claim is proven.

## Run the offline smoke

The smoke uses the MCP Python SDK only; continuous integration does not
install mcp-agent. From the repository root, with `@knolo/core` and
`@knolo/mcp` already built.

```bash
python -m pip install -r examples/mcp_agent/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/mcp_agent/mcp_agent_smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and
`knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and
`KNOLO_MCP_ARGS` to start the published server instead:

```bash
npx -y @knolo/mcp@0.2.4 --config "$KNOLO_MCP_CONFIG"
```

The smoke lists the four tools, checks that the graph tools are absent, then
searches for `enterprise refunds`. It expects the refunds excerpt, an object
id, a `sha256-` state root, and a `qr_` receipt id. It does not call a model.

## Run the app

With `KNOLO_MCP_CONFIG` set, `mcp_agent.config.yaml` edited to that absolute
path, and a provider key exported for the model:

```bash
pip install 'mcp-agent[openai]'
python examples/mcp_agent/mcp_agent_app.py
```

mcp-agent starts the Knolo server as declared and the model decides when to
call `knolo_search`. This module never sets the caller; pins, policy, and the
audit directory stay in the config file.

The integration page is [docs/integrations/mcp-agent.md](../../docs/integrations/mcp-agent.md).
Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
