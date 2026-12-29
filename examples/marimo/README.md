# marimo

One [marimo](https://docs.marimo.io/guides/editor_features/ai_completion/#mcp-servers) process reads a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.6`. The server is stdio only. The host owns the model. This example does not call a model, and it does not read an API key.

marimo configures stdio MCP servers under `[mcp.mcpServers.<name>]` in `marimo.toml` and loads them through `marimo._server.ai.mcp.client.MCPClient` over `StdioTransportConnector`. A search returns hits and an `openclaw-knolo-query-v1` receipt id. The fixture has no pinned graph, so the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status` (registered by marimo as `mcp_knolo_knolo_*`).

Verification checks the image bytes, the state root, and the policy root. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met. A receipt is an integrity check. It does not mean a claim is proven.

Search keeps each remaining term as a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped.

## Configure marimo with `marimo.toml`

Add the block from [`marimo.toml`](marimo.toml) to your user or project `marimo.toml` and replace the placeholder path with an absolute `knolo-mcp.json` path:

```toml
[mcp.mcpServers.knolo]
command = "npx"
args = ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/path/to/knolo-mcp.json"]
```

## Run the unit tests and offline smoke

From the repository root, with `@knolo/core` and `@knolo/mcp` already built. Python 3.11 or newer:

```bash
python -m pip install -r examples/marimo/requirements.txt
python -m unittest discover -s examples/marimo -v

config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/marimo/smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to start the published server instead:

```bash
npx -y @knolo/mcp@0.2.6 --config "$KNOLO_MCP_CONFIG"
```

The smoke validates [`marimo.toml`](marimo.toml) through marimo's config loader, connects marimo's `MCPClient` over stdio, checks that only the four read-only tools are exposed (and that the KAR and KITE graph tools are absent), runs `knolo_status`, `knolo_verify`, `knolo_search` for `enterprise refunds`, verifies the written `openclaw-knolo-query-v1` receipt file on disk, and fetches the matched chunk via `knolo_get`. It then points the server at an unwritable audit directory to check that `knolo_search` fails closed with `AUDIT_UNAVAILABLE` without leaking chunk text, checks that missing or invalid configs fail closed before serving stdio, and runs [`notebook.py`](notebook.py) headlessly through `app.run()`. The client disconnects cleanly before exit.

## Interactive notebook

To inspect a mounted Knowledge Image interactively in marimo without calling a model:

```bash
marimo edit examples/marimo/notebook.py
```

The integration page is [docs/integrations/marimo.md](../../docs/integrations/marimo.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
