# Anthropic TypeScript / JavaScript SDK

The official [Anthropic TypeScript/JavaScript SDK](https://github.com/anthropics/anthropic-sdk-typescript) (`@anthropic-ai/sdk`) provides `mcpTools(tools, mcpClient)` under `@anthropic-ai/sdk/helpers/beta/mcp`, which converts tools listed from an MCP `Client` into runnable tools for `anthropic.beta.messages.toolRunner(...)`. The Node.js example is [`examples/anthropic_js`](../../examples/anthropic_js/README.md). It uses stdio only. The command a host runs is:

```bash
npx -y @knolo/mcp@0.2.5 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.5` is the npm release. A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller.

## What a search returns

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. The system prompt tells Claude to include each receipt id in its reply. The offline smoke lists the four tools, converts them with `mcpTools`, validates each runnable tool schema, runs `knolo_search` for `enterprise refunds`, fetches the hit with `knolo_get`, runs `knolo_verify`, and checks that an unwritable audit directory returns `AUDIT_UNAVAILABLE`. The default smoke does not call a model.

## What a pass means

Verification checks the image bytes, the state root, and the policy root. A valid receipt means that check ran for the query. It does not mean a passage is true, safe, or complete.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met. It does not mean a claim is proven. `UNSATISFIED_EVIDENCE_REQUIREMENTS` is a completed evaluation.

The server does not download images, write knowledge, or call a model. A running server reloads on the next tool call when the config file and the image match the pin. A pin mismatch is `IMAGE_INVALID` and returns no hits. Reconnecting the host without replacing the process does not repair a failed pin check.

## Install

Node.js 20 or newer:

```bash
npm --prefix examples/anthropic_js ci
```

Build a fixture from this repository, or point `KNOLO_MCP_CONFIG` at an image you already pinned:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
node examples/anthropic_js/smoke.mjs
```

Pass `--live` with `ANTHROPIC_API_KEY` set to invoke Claude via `toolRunner`. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to launch the published `@knolo/mcp@0.2.5` package through `npx`.

Server configuration is documented in the [`@knolo/mcp` README](../../packages/mcp/README.md).
