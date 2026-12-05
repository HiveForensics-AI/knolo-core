# autogen

One [AutoGen](https://microsoft.github.io/autogen/) process reads a
pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.4`. The server
is stdio only. The host owns the model. This example does not call one,
and it does not read an API key.

AutoGen speaks MCP through `McpWorkbench` in `autogen_ext.tools.mcp`.
The workbench takes a `StdioServerParams` — a command and an argument
list passed separately, so a path that contains spaces stays one
argument — and exposes the server's tools to an agent as ordinary
AutoGen tools. An agent run, and the model client it needs, belong to
the host. AG2 agents can consume the same stdio server through their own
MCP client; the server value does not change.

A search returns hits and an `openclaw-knolo-query-v1` receipt id. The
fixture has no pinned graph, so the server exposes `knolo_search`,
`knolo_get`, `knolo_verify`, and `knolo_status`.

Verification checks the image pin and policy. It does not decide that a
claim is true. `SATISFIED`, on the KAR tools, means evidence requirements
were met. A receipt is an integrity check. It does not mean a claim is
proven.

Search keeps each remaining term as a whole word. Unquoted stopwords and
terms shorter than 3 characters are dropped.

## Run the offline smoke

From the repository root, with `@knolo/core` and `@knolo/mcp` already
built. Python 3.11 or newer:

```bash
python -m pip install -r examples/autogen/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/autogen/smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy,
and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND`
and `KNOLO_MCP_ARGS` to start the published server instead:

```bash
npx -y @knolo/mcp@0.2.4 --config "$KNOLO_MCP_CONFIG"
```

The smoke opens an `McpWorkbench` on the stdio parameters, lists the
four tools, checks that the graph tools are absent, then searches for
`enterprise refunds`. It expects the refunds excerpt, an object id, a
`sha256-` state root, and a `qr_` receipt id. It does not construct an
agent or a model client, and it does not call a model. It also points
the server at an unwritable audit directory and checks that
`knolo_search` returns `AUDIT_UNAVAILABLE`.

The integration page is [docs/integrations/autogen.md](../../docs/integrations/autogen.md).
Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
