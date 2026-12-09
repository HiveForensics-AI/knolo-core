# chainlit

One [Chainlit](https://docs.chainlit.io/) chat app reads a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.4`. The server is stdio only. The host owns the model. This example does not call one, and it does not read an API key.

`chainlit_app.py` opens the stdio MCP server with the MCP Python SDK, lists its tools on chat start, and answers each message by calling `knolo_search`. The reply is the search result the server returned, so the example is deterministic and needs no model. A real deployment hands the tool list to a model; Knolo stays the same. The command and argument list are passed separately, so a path that contains spaces stays one argument.

A search returns hits and an `openclaw-knolo-query-v1` receipt id. The fixture has no pinned graph, so the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met. A receipt is an integrity check. It does not mean a claim is proven.

Search keeps each remaining term as a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped.

## Run the offline smoke

The smoke uses the MCP Python SDK only; it does not import Chainlit, so continuous integration does not install the web stack. From the repository root, with `@knolo/core` and `@knolo/mcp` already built.

```bash
python -m pip install -r examples/chainlit/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/chainlit/chainlit_smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to start the published server instead:

```bash
npx -y @knolo/mcp@0.2.4 --config "$KNOLO_MCP_CONFIG"
```

The smoke lists the four tools, checks that the graph tools are absent, then searches for `enterprise refunds`. It expects the refunds excerpt, an object id, a `sha256-` state root, and a `qr_` receipt id. It does not start a web server and it does not call a model.

## Run the app

With `KNOLO_MCP_CONFIG` set to an absolute config path:

```bash
chainlit run examples/chainlit/chainlit_app.py
```

Importing `chainlit_app.py` does not connect and does not call a model; the connection opens on chat start and closes on chat end.

The integration page is [docs/integrations/chainlit.md](../../docs/integrations/chainlit.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
