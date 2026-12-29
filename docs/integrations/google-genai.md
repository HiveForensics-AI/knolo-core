# Google GenAI Python SDK

The official [Google GenAI Python SDK](https://github.com/googleapis/python-genai) (`google-genai`) can pass a live MCP `ClientSession` connected to the published Knolo MCP server directly into `GenerateContentConfig(tools=[session])`. The Python example is [`examples/google_genai_python`](../../examples/google_genai_python/README.md). It uses stdio only. The command a host runs is:

```bash
npx -y @knolo/mcp@0.2.5 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.5` is the npm release. A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller.

## What a search returns

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. The system instruction tells Gemini to include each receipt id in its reply. The offline smoke lists the four tools, verifies `GenerateContentConfig(tools=[session])` and Gemini `FunctionDeclaration` conversion, runs one `knolo_search` for `enterprise refunds`, fetches the hit with `knolo_get`, runs `knolo_verify`, and checks that an unwritable audit directory returns `AUDIT_UNAVAILABLE`. The default smoke does not call a model.

## What a pass means

Verification checks the image bytes, the state root, and the policy root. A valid receipt means that check ran for the query. It does not mean a passage is true, safe, or complete.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met. It does not mean a claim is proven. `UNSATISFIED_EVIDENCE_REQUIREMENTS` is a completed evaluation.

The server does not download images, write knowledge, or call a model. A running server reloads on the next tool call when the config file and the image match the pin. A pin mismatch is `IMAGE_INVALID` and returns no hits. Reconnecting the host without replacing the process does not repair a failed pin check.

## Install

Python 3.11 or newer:

```bash
python -m pip install -r examples/google_genai_python/requirements.txt
```

Build a fixture from this repository, or point `KNOLO_MCP_CONFIG` at an image you already pinned:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/google_genai_python/smoke.py
```

Pass `--live` with `GEMINI_API_KEY` set to invoke Gemini against the live MCP session. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to launch the published `@knolo/mcp@0.2.5` package through `npx`.

Server configuration is documented in the [`@knolo/mcp` README](../../packages/mcp/README.md).
