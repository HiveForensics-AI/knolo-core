# flowise

One [Flowise](https://flowiseai.com/) Agentflow reads a pinned Knolo V5
Knowledge Image through `@knolo/mcp@0.2.5`. The server is stdio only. The
host owns the model. This example does not call one, and it does not read
an API key.

Flowise reaches a stdio server through its Custom MCP node. The node
takes one JSON value — a command and its arguments — and exposes the
server's tools to the flow. `mcp.json` in this directory is that value,
with the config path left as the placeholder `/absolute/knolo-mcp.json`:

```json
{
  "command": "npx",
  "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/knolo-mcp.json"]
}
```

`flow.json` in this directory is that wiring as an importable Flowise
chatflow: a Custom MCP node carrying the same JSON value, connected to
a Tool Agent whose system message answers only from `knolo_search`
results and cites the receipt id and stateRoot. Import it, replace the
placeholder with the absolute path of a `knolo-mcp.json` whose image,
policy, and audit paths are absolute, and set the agent's model and API
key on the host; this repository does not run that step. Building the
flow by hand works too: add a Custom MCP node, paste the JSON above as
its MCP Server Config, and wire the node's tools to the agent node.

The fixture has no pinned graph, so the server exposes `knolo_search`,
`knolo_get`, `knolo_verify`, and `knolo_status`.

Verification checks the image pin and policy. It does not decide that a
claim is true. `SATISFIED`, on the KAR tools, means evidence requirements
were met. A receipt is an integrity check. It does not mean a claim is
proven. A policy denial returns `ACCESS_DENIED`. An unwritable audit
directory returns `AUDIT_UNAVAILABLE` and no hits.

Search keeps each remaining term as a whole word. Unquoted stopwords and
terms shorter than 3 characters are dropped.

`npx` needs Node on the host that runs Flowise. A Flowise container needs
Node inside the image. This example does not add a container.

The integration page is [docs/integrations/flowise.md](../../docs/integrations/flowise.md).
Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

## Run the offline smoke

The smoke does not start Flowise. It starts the server named in
`mcp.json` with the MCP Python SDK, lists the tools a Custom MCP node
would receive, runs one search, verifies the image, reads the hit back
with `knolo_get`, and checks that a search fails closed with
`AUDIT_UNAVAILABLE` when the audit directory cannot be written. It also
checks that `flow.json` carries the same Custom MCP value as
`mcp.json`. From the repository root, with
`@knolo/core` and `@knolo/mcp` already built. Python 3.11 or newer:

```bash
python -m pip install -r examples/flowise/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/flowise/smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy,
and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND`
and `KNOLO_MCP_ARGS` to start the published server instead:

```bash
npx -y @knolo/mcp@0.2.5 --config "$KNOLO_MCP_CONFIG"
```

The smoke checks the published pin in `mcp.json` and `flow.json`, lists
the four tools, checks that the graph tools are absent, then searches
for `enterprise refunds`. It expects the refunds excerpt, an object id,
a `sha256-` state root, and a `qr_` receipt id, a valid `knolo_verify`,
a ready `knolo_status`, the hit content from `knolo_get`, and an
`AUDIT_UNAVAILABLE` error with no hits when the receipt cannot be
persisted. It does not start Flowise and it does not call a model.

---

## License

Apache-2.0
