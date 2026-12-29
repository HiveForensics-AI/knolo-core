# Qwen-Agent

Qwen-Agent can call the published Knolo MCP server over stdio. The Python example is [`examples/qwen_agent`](../../examples/qwen_agent/README.md). Qwen-Agent starts each MCP server from a `mcpServers` block, the same block every other host uses. Knolo does not call a model and does not read an API key. An agent run belongs to the host.

```bash
npx -y @knolo/mcp@0.2.4 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.4` is the npm release. A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller.

`examples/qwen_agent/assistant.py` builds a `qwen_agent.agents.Assistant` and passes the `mcpServers` block as `function_list`, which is how Qwen-Agent enables MCP tools. Qwen-Agent starts the server as a subprocess and the model decides when to call `knolo_search`. This repository does not commit a model configuration or an API key.

`npx` needs Node on the host. The config path stays on the argument list. It is not an environment variable.

## What a search returns

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. Each hit carries an object id and the image state root. The offline smoke checks the published pin, lists the four tools, and runs one search for `enterprise refunds` against a fixture image. Each kept term is a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped. The smoke invokes the registered tool through Qwen-Agent without calling a model.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root. A policy denial returns `ACCESS_DENIED`. An unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model.

## Python

Install the pinned Qwen-Agent release and the compatible MCP 1.30.0 client with the following command.

```bash
python -m pip install -r examples/qwen_agent/requirements.txt
```

Build a fixture from this repository, or point `KNOLO_MCP_CONFIG` at an image you already pinned:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
```

Continuous integration starts `packages/mcp/bin/knolo-mcp.mjs` with Node so the job does not depend on a registry fetch of Knolo. Set `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` for that path. The default command is `npx` with `@knolo/mcp@0.2.4`. The smoke runs on Python 3.12. The Node half of that job stays on Node 20.

The smoke reads the four registered names from the assistant and calls `knolo-knolo_search` through its function map. It verifies the result against the audit receipt on disk.

This repository does not publish a Qwen-Agent toolkit. PyPI `knolo` 5.5.1 has no KAR. This tree's `knolo` package is 5.6.0. It evaluates public KAR V5 and replays a KITE certificate.

Server configuration is documented in the [`@knolo/mcp` README](../../packages/mcp/README.md).
