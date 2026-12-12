# Run Knolo with mcp-agent

One [mcp-agent](https://docs.mcp-agent.com) application reads a pinned Knolo
V5 Knowledge Image through `@knolo/mcp@0.2.4`. mcp-agent manages the
lifecycle of MCP server connections from its config (`mcp.servers` in
`mcp_agent.config.yaml`), so the Knolo stdio server plugs in as one entry. The
two checks below run locally without a model or a provider key.

`mcp_agent_app.py` builds an `mcp_agent.agents.agent.Agent` with
`server_names=["knolo"]`, and shows `MCPAggregator(server_names=[...])`
for listing tools directly. `mcp_agent.config.yaml` declares the `knolo`
server with the published command. The fixture has no pinned graph, so the
server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and
`knolo_status`.

Verification checks the image pin and policy. It does not decide that a claim
is true. `SATISFIED`, on the KAR tools, means evidence requirements were met.
A receipt is an integrity check. It does not mean a claim is proven.

## Build the local server

Run these commands from the repository root. Both checks use this build.

```bash
npm ci --ignore-scripts
npm run build --workspace @knolo/core --workspace @knolo/mcp
```

## Run the SDK check

Use a fresh Python environment. This is the check that runs in CI.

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

## Run the mcp-agent check

Use a second virtual environment. The host package mcp-agent 0.2.6 imports
the MCP 1.x FastMCP API. The standalone check above uses MCP 2.x.

    python -m pip install -r examples/mcp_agent/requirements-host.txt
    python examples/mcp_agent/host_smoke.py

The test checks the published command in the sample YAML, then redirects
a temporary copy to the local server. It launches the app from outside its
directory and checks the four tool names through both Agent and MCPAggregator.
The first `knolo_` in `knolo_knolo_search` is the server namespace.
The agent searches for `enterprise refunds` and checks the excerpt, state
root and receipt on disk. The output includes the receipt ID. Temporary
files are removed on exit.

## Run the app with your own image

To run the app with the published server, set the path after
`--config` in `examples/mcp_agent/mcp_agent.config.yaml` to the absolute
path of your Knolo configuration. Then run

    python examples/mcp_agent/mcp_agent_app.py

The sample YAML uses npx, which may download the pinned package on first use.

See the [integration guide](../../docs/integrations/mcp-agent.md) and
the [server configuration](../../packages/mcp/README.md).

## License

Apache-2.0
