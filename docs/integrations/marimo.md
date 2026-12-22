# marimo

marimo can call the published Knolo MCP server over stdio. The Python example and `marimo.toml` template are in [`examples/marimo`](../../examples/marimo/README.md). Knolo does not call a model and does not read an API key. Any notebook AI assistant call belongs to the host.

```bash
npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.6` is the npm release. A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller.

## `marimo.toml` configuration

marimo registers local stdio MCP servers under `[mcp.mcpServers.<name>]` in `marimo.toml`:

```toml
[mcp.mcpServers.knolo]
command = "npx"
args = ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/path/to/knolo-mcp.json"]
```

marimo parses that block into `MCPServerStdioConfig`, creates a `StdioTransportConnector`, and namespaces discovered tools under `mcp_knolo_<tool>`.

## What a search returns

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. Each hit carries an object id and the image state root. The offline smoke parses a rendered `marimo.toml` with marimo's own config loader, connects marimo's `MCPClient` over stdio, lists the four tools, runs `knolo_status`, `knolo_verify`, `knolo_search` for `enterprise refunds`, verifies the receipt file on disk, reads the chunk back with `knolo_get`, and executes [`examples/marimo/notebook.py`](../../examples/marimo/notebook.py) headlessly via `app.run()`. Each kept term is a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped. The smoke does not call a model. It also points the server at an unwritable audit directory and checks that `knolo_search` returns `AUDIT_UNAVAILABLE` without leaking chunk text, and checks that missing or malformed configs exit non-zero before serving stdio.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model.

## Python

Python 3.11 or newer, `marimo` 0.26.1, and `mcp` 2.4.0:

```bash
python -m pip install -r examples/marimo/requirements.txt
```

Build a fixture from this repository, or point `KNOLO_MCP_CONFIG` at an image you already pinned:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
```

Run the config tests and offline smoke against the local built server without a registry fetch:

```bash
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python -m unittest discover -s examples/marimo -v
python examples/marimo/smoke.py
```

Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to run against the published `@knolo/mcp@0.2.6` package via `npx`.

The example also includes a reactive notebook at [`examples/marimo/notebook.py`](../../examples/marimo/notebook.py) that connects marimo's `MCPClient` to the configured server without calling a model:

```bash
marimo edit examples/marimo/notebook.py
```

This repository does not publish a `knolo-marimo` package. marimo talks to `@knolo/mcp` directly over stdio.

Server configuration is documented in the [`@knolo/mcp` README](../../packages/mcp/README.md).
