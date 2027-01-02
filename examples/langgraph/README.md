# langgraph

One [LangGraph](https://docs.langchain.com/oss/python/langgraph/overview) process reads a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.7`. The server is stdio only. The host owns the model. This example does not call one, and it does not read an API key.

`MultiServerMCPClient` from `langchain-mcp-adapters` starts `knolo-mcp` with a stdio connection. The command and argument list are passed separately, so a path that contains spaces stays one argument. Before connecting, `server.pinned_mounts` fails closed unless every mount in the config pins both the image `sha256` digest and the `sha256-` state root. A search returns hits and an `openclaw-knolo-query-v1` receipt id. The fixture has no pinned graph, so the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.

`graph.build_graph` is a deterministic two-node `StateGraph` with no model node: `search` runs `knolo_search` and rejects a hit whose state root is not one of the pinned roots, then `verify` runs `knolo_verify` as the final node and requires every mount to report `valid`. A host that does call a model can put the same tools behind its own agent node. That call stays outside this repository.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met. A receipt is an integrity check. It does not mean a claim is proven.

Search keeps each remaining term as a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped.

## Run the offline smoke

From the repository root, with `@knolo/core` and `@knolo/mcp` already built. Python 3.11 or newer:

```bash
python -m pip install -r examples/langgraph/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/langgraph/smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to start the published server instead:

```bash
npx -y @knolo/mcp@0.2.7 --config "$KNOLO_MCP_CONFIG"
```

The smoke lists the four tools, checks that the graph tools are absent, then runs the graph for `enterprise refunds`. It expects the refunds excerpt, an object id, the pinned `sha256-` state root, a `qr_` receipt id, and a final `knolo_verify` pass. It does not construct a model and it does not call one. It also points the server at an unwritable audit directory and checks that `knolo_search` returns `AUDIT_UNAVAILABLE` without leaking chunk text, and that a missing or invalid config exits before serving tools.

Tool errors raise instead of becoming a model-visible message (`handle_tool_errors=False`), so a failed audit or pin check can never be read as an empty result.

The integration page is [docs/integrations/langgraph.md](../../docs/integrations/langgraph.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
