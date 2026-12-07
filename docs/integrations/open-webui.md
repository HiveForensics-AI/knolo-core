# Open WebUI

Open WebUI can call Knolo tools through [mcpo](https://github.com/open-webui/mcpo). The example is [`examples/open-webui`](../../examples/open-webui/README.md). Knolo does not call a model and does not read an API key. An agent run belongs to the host.

Open WebUI's own MCP client speaks Streamable HTTP. `@knolo/mcp` does not. mcpo starts the stdio server and exposes the tools as OpenAPI. The HTTP surface is mcpo. The Knolo process does not listen on a port.

```bash
npx -y @knolo/mcp@0.2.4 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.4` is the npm release. A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller.

## Bridge

Python 3.11 or newer and `mcpo` 0.0.22. mcpo 0.0.22 listens on `127.0.0.1` unless `--host` says otherwise. Set an API key. `--strict-auth` also covers the docs and the OpenAPI schema.

```bash
python -m pip install -r examples/open-webui/requirements.txt
export MCPO_API_KEY=set-a-private-api-key
mcpo --host 127.0.0.1 --port 8000 --api-key "$MCPO_API_KEY" --strict-auth -- \
  npx -y @knolo/mcp@0.2.4 --config /absolute/knolo-mcp.json
```

In Open WebUI, open Settings, then Integrations, then External Tool Servers. Add a connection with type OpenAPI, URL `http://127.0.0.1:8000`, and bearer auth using that API key. Do not add this URL as MCP Streamable HTTP. A missing or relative Knolo config path fails closed.

When Open WebUI runs in another container, `127.0.0.1` is that container, not the mcpo process. Use `--host 0.0.0.0` only inside the mcpo container, keep the API key, and do not publish the port on a public interface. Point Open WebUI at the container address. Mount the image and `knolo-mcp.json` and use in-container absolute paths.

## What a search returns

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. Each hit carries an object id and the image state root. The offline smoke calls `knolo_status` and one search for `enterprise refunds` through the bridge, then reads the receipt file. Each kept term is a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped. The smoke does not call a model. A request without the API key gets HTTP 401.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model.

## Python

Build a fixture from this repository, or point `KNOLO_MCP_CONFIG` at an image you already pinned:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
```

Continuous integration starts `packages/mcp/bin/knolo-mcp.mjs` with Node so the job does not depend on a registry fetch of Knolo. Set `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` for that path. The default command is `npx` with `@knolo/mcp@0.2.4`. The smoke runs on Python 3.12. The Node half of that job stays on Node 20.

This repository does not publish an Open WebUI tool. mcpo talks to the MCP server directly. Submitting a tool to the Open WebUI community hub is a separate step. PyPI `knolo` 5.5.1 has no KAR. This tree's `knolo` package is 5.6.0. It evaluates public KAR V5 and replays a KITE certificate.

Server configuration is documented in the [`@knolo/mcp` README](../../packages/mcp/README.md).
