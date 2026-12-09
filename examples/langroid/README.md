# langroid

One [Langroid](https://langroid.github.io/langroid/notes/mcp-tools/) agent reads a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.4`. Langroid turns MCP tools into `ToolMessage` subclasses through a FastMCP stdio transport, so the Knolo server plugs in without a custom client. The host owns the model. This example does not call one on import, and it does not read an API key at import time.

`langroid_agent.py` builds a `StdioTransport` from the config path and loads one `ToolMessage` subclass per Knolo tool with `get_tools_async`. A fresh transport each call keeps stdio sessions single-use, which Langroid recommends. The smoke uses the MCP Python SDK directly, so it needs no model and no API key. The fixture has no pinned graph, so the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met. A receipt is an integrity check. It does not mean a claim is proven.

Search keeps each remaining term as a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped.

## Run the offline smoke

The smoke uses the MCP Python SDK only; continuous integration does not install Langroid. From the repository root, with `@knolo/core` and `@knolo/mcp` already built.

```bash
python -m pip install -r examples/langroid/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/langroid/langroid_smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to start the published server instead:

```bash
npx -y @knolo/mcp@0.2.4 --config "$KNOLO_MCP_CONFIG"
```

The smoke lists the four tools, checks that the graph tools are absent, then searches for `enterprise refunds`. It expects the refunds excerpt, an object id, a `sha256-` state root, and a `qr_` receipt id. It does not call a model.

## Run the agent tool loader

With `KNOLO_MCP_CONFIG` set to an absolute config path:

```bash
python examples/langroid/langroid_agent.py
```

It prints the Knolo tool class names Langroid generated. Enabling them on a `ChatAgent` and giving it a model is up to the host; this module never sets the caller, and pins, policy, and the audit directory stay in the config file.

The integration page is [docs/integrations/langroid.md](../../docs/integrations/langroid.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
