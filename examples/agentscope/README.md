# agentscope

One [AgentScope](https://docs.agentscope.io/) process reads a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.6`. The server is stdio only. The host owns the model. This example does not call one, and it does not read an API key.

AgentScope 2.0.12 starts the server with `MCPClient` and `StdioMCPConfig`. Stdio is stateful: call `connect()`, then `close()`. The command and argument list are passed separately, so a path that contains spaces stays one argument. Register the connected client on a `Toolkit`. A search returns hits and an `openclaw-knolo-query-v1` receipt id. The fixture has no pinned graph, so the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Toolkit names are `mcp__knolo__` plus the server tool name.

`enable_tools=["knolo_search", "knolo_get"]` registers only those two tools. The smoke checks that narrower set, then closes that client too.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met. A receipt is an integrity check. It does not mean a claim is proven.

Search keeps each remaining term as a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped.

## Run the offline smoke

From the repository root, with `@knolo/core` and `@knolo/mcp` already built. Python 3.11 or newer:

```bash
python -m pip install -r examples/agentscope/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="$(node -p 'JSON.stringify([path.resolve("packages/mcp/bin/knolo-mcp.mjs")])')"
python examples/agentscope/smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to start the published server instead:

```bash
npx -y @knolo/mcp@0.2.6 --config "$KNOLO_MCP_CONFIG"
```

The smoke registers the four tools, checks that the graph tools are absent, searches for `enterprise refunds`, and runs `knolo_verify`. It expects the refunds excerpt, an object id, a `sha256-` state root, a `qr_` receipt id, and `valid: true`. It does not construct an agent and it does not call a model. It also points the server at an unwritable audit directory and checks that `knolo_search` returns `AUDIT_UNAVAILABLE`.

The integration page is [docs/integrations/agentscope.md](../../docs/integrations/agentscope.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
