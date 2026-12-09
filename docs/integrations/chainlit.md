# Chainlit

Chainlit is a chat UI for LLM apps. The Python example is [`examples/chainlit`](../../examples/chainlit/README.md). It opens Knolo's stdio MCP server with the MCP Python SDK, so it does not depend on a Chainlit-specific MCP transport. Knolo does not call a model and does not read an API key. An app run belongs to the host.

```bash
npx -y @knolo/mcp@0.2.4 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.4` is the npm release. A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller.

`examples/chainlit/chainlit_app.py` opens the server on chat start, lists its tools, and answers each message by calling `knolo_search`. The reply is the search result the server returned, so the example is deterministic and needs no model. A real deployment hands the tool list to a model; Knolo stays the same. This repository does not commit a model configuration or an API key.

`npx` needs Node on the host. The config path stays on the argument list. It is not an environment variable. The command and argument list are passed separately, so a path that contains spaces stays one argument.

## What a search returns

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. Each hit carries an object id and the image state root. The offline smoke checks the published pin, lists the four tools, and runs one search for `enterprise refunds` against a fixture image. Each kept term is a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped. The smoke does not call a model and does not start a web server.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root. A policy denial returns `ACCESS_DENIED`. An unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model.

## Python

Python 3.10 or newer. The smoke needs the `mcp` package 2.3.0; the app also needs `chainlit` 2.12.0:

```bash
python -m pip install -r examples/chainlit/requirements.txt
```

Build a fixture from this repository, or point `KNOLO_MCP_CONFIG` at an image you already pinned:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
```

Continuous integration starts `packages/mcp/bin/knolo-mcp.mjs` with Node so the job does not depend on a registry fetch of Knolo. Set `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` for that path. The default command is `npx` with `@knolo/mcp@0.2.4`. The smoke runs on Python 3.12. The Node half of that job stays on Node 20.

The smoke `examples/chainlit/chainlit_smoke.py` uses `Client` with `StdioServerParameters` from `mcp` 2.3.0. `list_tools` lists the tools, and `call_tool` runs `knolo_search`. The smoke does not import Chainlit, so the CI job does not install the web stack.

This repository does not publish a Chainlit toolkit. PyPI `knolo` 5.5.1 has no KAR. This tree's `knolo` package is 5.6.0. It evaluates public KAR V5 and replays a KITE certificate.

Server configuration is documented in the [`@knolo/mcp` README](../../packages/mcp/README.md).
