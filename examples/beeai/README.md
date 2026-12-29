# beeai

One [BeeAI](https://framework.beeai.dev/modules/tools#mcp) agent reads a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.4`. BeeAI turns an MCP client into `MCPTool` instances with `MCPTool.from_client`, so the Knolo stdio server plugs in through the plain `mcp` client. The host owns the model. This example does not call one on import, and it does not read an API key at import time.

`beeai_agent.py` builds a `StdioServerParameters` from the config path and loads one `MCPTool` per Knolo tool with `MCPTool.from_client(stdio_client(...))`. A fresh stdio client each call keeps the session single-use. The smoke runs a search through the BeeAI adapter without a model or API key. The fixture has no pinned graph, so the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met. A receipt is an integrity check. It does not mean a claim is proven.

Search keeps each remaining term as a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped.

## Run the offline smoke

Use Python 3.11 through 3.14 with the pinned BeeAI and MCP dependencies. From the repository root, with `@knolo/core` and `@knolo/mcp` already built.

```bash
python -m pip install -r examples/beeai/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/beeai/beeai_smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to start the published server instead:

```bash
npx -y @knolo/mcp@0.2.4 --config "$KNOLO_MCP_CONFIG"
```

The smoke lists the four tools, checks that the graph tools are absent, then searches for `enterprise refunds`. It expects the refunds excerpt, an object id, a `sha256-` state root, and a `qr_` receipt id. It does not call a model.

## Run the tool loader

With `KNOLO_MCP_CONFIG` set to an absolute config path:

```bash
python -m pip install -r examples/beeai/requirements.txt
python examples/beeai/beeai_agent.py
```

It prints the Knolo tool names BeeAI loaded. Passing them to a `RequirementAgent` with a model is up to the host; this module never sets the caller, and pins, policy, and the audit directory stay in the config file.

The integration page is [docs/integrations/beeai.md](../../docs/integrations/beeai.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
