# LangGraph

LangGraph can call the published Knolo MCP server over stdio. The Python example is [`examples/langgraph`](../../examples/langgraph/README.md). Knolo does not call a model and does not read an API key. A model node belongs to the host.

```bash
npx -y @knolo/mcp@0.2.7 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.7` is the npm release. A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller.

## What a search returns

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. Each hit carries an object id and the image state root. The offline smoke lists the four tools and runs one search for `enterprise refunds` against a fixture image. Each kept term is a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped. The smoke does not call a model. It also points the server at an unwritable audit directory and checks that `knolo_search` returns `AUDIT_UNAVAILABLE`.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model.

## Python

Python 3.11 or newer, `langgraph` 1.3.6, and `langchain-mcp-adapters` 0.3.2:

```bash
python -m pip install -r examples/langgraph/requirements.txt
```

Build a fixture from this repository, or point `KNOLO_MCP_CONFIG` at an image you already pinned:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
```

Continuous integration starts `packages/mcp/bin/knolo-mcp.mjs` with Node so the job does not depend on a registry fetch of Knolo. Set `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` for that path. The default command is `npx` with `@knolo/mcp@0.2.7`. The smoke runs on Python 3.12. The Node half of that job stays on Node 20.

`MultiServerMCPClient` takes a stdio connection dict, so the config path is one argument. The example is a deterministic two-node `StateGraph` with no model node: `search` runs `knolo_search` and rejects a hit whose state root is not pinned in the config, then `verify` runs `knolo_verify` as the final node. Before connecting, the example fails closed unless every mount pins both the image `sha256` digest and the `sha256-` state root. Tool errors raise (`handle_tool_errors=False`) instead of becoming a model-visible message.

This repository does not publish a `knolo-langgraph` package. LangGraph talks to the MCP server directly. PyPI `knolo` 5.5.1 has no KAR. This tree's `knolo` package is 5.6.0. It evaluates public KAR V5 and replays a KITE certificate.

Server configuration is documented in the [`@knolo/mcp` README](../../packages/mcp/README.md).
