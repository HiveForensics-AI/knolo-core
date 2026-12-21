# anthropic_js

An example connecting the official [Anthropic TypeScript/JavaScript SDK](https://github.com/anthropics/anthropic-sdk-typescript) (`@anthropic-ai/sdk`) to a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.5` over stdio. The host owns the Claude model. The default smoke does not call a model and needs no API key.

[`server.mjs`](server.mjs) builds a `StdioClientTransport` from `KNOLO_MCP_CONFIG` and converts listed Knolo MCP tools with Anthropic's official `@anthropic-ai/sdk/helpers/beta/mcp` `mcpTools(tools, mcpClient)` helper for `anthropic.beta.messages.toolRunner(...)`. A search returns hits and an `openclaw-knolo-query-v1` receipt id.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met.

## Run the offline smoke

Node.js 20 or newer, from the repository root with `@knolo/core` and `@knolo/mcp` already built:

```bash
npm --prefix examples/anthropic_js ci
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
node examples/anthropic_js/smoke.mjs
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to launch the published server instead:

```bash
npx -y @knolo/mcp@0.2.5 --config "$KNOLO_MCP_CONFIG"
```

The offline smoke verifies:

- Only the four read-only V5 tools (`knolo_get`, `knolo_search`, `knolo_status`, `knolo_verify`) are exposed when no `kar` block is pinned.
- `@anthropic-ai/sdk/helpers/beta/mcp` `mcpTools(tools, client)` wraps all four MCP tools into valid runnable Anthropic tools.
- `knolo_search` invoked through the wrapped Anthropic tool returns the expected refunds excerpt and writes an `openclaw-knolo-query-v1` receipt to `auditDir`.
- `knolo_get` fetches the returned `objectId` and `knolo_verify` passes with matching `stateRoot`.
- Pointing `auditDir` at an unwritable path inside an isolated temporary directory fails closed with `AUDIT_UNAVAILABLE`.

## Optional live Claude run

To send a real request through `anthropic.beta.messages.toolRunner(...)`, set `ANTHROPIC_API_KEY` (and optionally `ANTHROPIC_MODEL`, default `claude-sonnet-4-5`) and pass `--live`:

```bash
export ANTHROPIC_API_KEY="your-key"
node examples/anthropic_js/smoke.mjs --live
```

The integration page is [docs/integrations/anthropic-js.md](../../docs/integrations/anthropic-js.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
