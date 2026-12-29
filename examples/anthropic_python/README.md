# anthropic_python

An example connecting the official [Anthropic Python SDK](https://github.com/anthropics/anthropic-sdk-python) (`anthropic`) to a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.5` over stdio. The host owns the Claude model. The default smoke does not call a model and needs no API key.

[`server.py`](server.py) builds `StdioServerParameters` from `KNOLO_MCP_CONFIG` and wraps listed Knolo MCP tools with Anthropic's official `anthropic.lib.tools.mcp.async_mcp_tool(tool, session)` helper for `client.beta.messages.tool_runner(...)`. A search returns hits and an `openclaw-knolo-query-v1` receipt id.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met.

## Run the offline smoke

Python 3.11 or newer, from the repository root with `@knolo/core` and `@knolo/mcp` already built:

```bash
python -m pip install -r examples/anthropic_python/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/anthropic_python/smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to start the published server instead:

```bash
npx -y @knolo/mcp@0.2.5 --config "$KNOLO_MCP_CONFIG"
```

The offline smoke verifies:

- Only the four read-only V5 tools (`knolo_get`, `knolo_search`, `knolo_status`, `knolo_verify`) are exposed when no `kar` block is pinned.
- `anthropic.lib.tools.mcp.async_mcp_tool` wraps and serializes all four MCP tools into valid Anthropic tool definitions.
- `knolo_search` invoked through the wrapped Anthropic tool returns the expected refunds excerpt and writes an `openclaw-knolo-query-v1` receipt to `auditDir`.
- `knolo_get` fetches the returned `objectId` and `knolo_verify` passes with matching `stateRoot`.
- Pointing `auditDir` at an unwritable path fails closed with `AUDIT_UNAVAILABLE`.

## Optional live Claude run

To send a real request through `AsyncAnthropic().beta.messages.tool_runner(...)`, set `ANTHROPIC_API_KEY` (and optionally `ANTHROPIC_MODEL`, default `claude-sonnet-4-5`) and pass `--live`:

```bash
export ANTHROPIC_API_KEY="your-key"
python examples/anthropic_python/smoke.py --live
```

The integration page is [docs/integrations/anthropic-python.md](../../docs/integrations/anthropic-python.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
