# qwen_agent

One [Qwen-Agent](https://qwenlm.github.io/Qwen-Agent/en/guide/core_moduls/mcp/) assistant reads a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.4`. Qwen-Agent starts each MCP server as a subprocess from a `mcpServers` block, so the Knolo stdio server plugs in through the same config every other host uses. The host owns the model. This example does not call one on import, and it does not read an API key at import time.

`assistant.py` builds a `qwen_agent.agents.Assistant` and passes the `mcpServers` block as `function_list`, which is how Qwen-Agent enables MCP tools. The smoke uses the MCP Python SDK directly, so it needs no model and no API key. The fixture has no pinned graph, so the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met. A receipt is an integrity check. It does not mean a claim is proven.

Search keeps each remaining term as a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped.

## Run the offline smoke

The smoke uses the MCP Python SDK only; continuous integration does not install Qwen-Agent. From the repository root, with `@knolo/core` and `@knolo/mcp` already built.

```bash
python -m pip install -r examples/qwen_agent/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/qwen_agent/qwen_agent_smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to start the published server instead:

```bash
npx -y @knolo/mcp@0.2.4 --config "$KNOLO_MCP_CONFIG"
```

The smoke lists the four tools, checks that the graph tools are absent, then searches for `enterprise refunds`. It expects the refunds excerpt, an object id, a `sha256-` state root, and a `qr_` receipt id. It does not call a model.

## Run the assistant

With `KNOLO_MCP_CONFIG` set and `DASHSCOPE_API_KEY` exported for the model:

```bash
python examples/qwen_agent/assistant.py "What is the refund window?"
```

Qwen-Agent starts the Knolo server as a subprocess and the model decides when to call `knolo_search`. This module never sets the caller; pins, policy, and the audit directory stay in the config file.

The integration page is [docs/integrations/qwen-agent.md](../../docs/integrations/qwen-agent.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
