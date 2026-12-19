# livekit_agents

One [LiveKit Agents](https://docs.livekit.io/agents/build/tools/#mcp) process reads a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.5`. The server is stdio only. The host owns the model and voice/agent session. This example does not call a model, and it does not read an API key.

`MCPServerStdio` starts `knolo-mcp` over stdio. A search returns hits and an `openclaw-knolo-query-v1` receipt id. The fixture has no pinned graph, so the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met. A receipt is an integrity check. It does not mean a claim is proven.

Search keeps each remaining term as a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped.

## Run the offline smoke

From the repository root, with `@knolo/core` and `@knolo/mcp` already built. Python 3.11 or newer:

```bash
python -m pip install -r examples/livekit_agents/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/livekit_agents/smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to start the published server instead:

```bash
npx -y @knolo/mcp@0.2.5 --config "$KNOLO_MCP_CONFIG"
```

The smoke validates config parsing, lists the four tools, checks that the graph tools are absent, calls `knolo_verify`, searches for `enterprise refunds`, and fetches the matched object with `knolo_get`. It expects the refunds excerpt, an object id, a `sha256-` state root, and a `qr_` receipt id written as `openclaw-knolo-query-v1`. It does not construct an `AgentSession` and it does not call a model. It also points the server at an unwritable audit directory and checks that `knolo_search` returns `AUDIT_UNAVAILABLE`.

A host that does run a LiveKit `AgentSession` passes `mcp_servers=[knolo_mcp_server()]` to `AgentSession(...)`. That session stays outside this repository.

The integration page is [docs/integrations/livekit-agents.md](../../docs/integrations/livekit-agents.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
