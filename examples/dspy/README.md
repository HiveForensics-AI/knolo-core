# DSPy

One [DSPy](https://dspy.ai/) Python process reads a pinned Knolo V5 Knowledge
Image through `@knolo/mcp@0.2.7` over stdio. The host owns the language model.
The offline smoke tests do not call a model and do not read an API key.

`server.py` builds `StdioServerParameters` for `@knolo/mcp@0.2.7` and wraps
discovered MCP tools into native DSPy tools with `dspy.Tool.from_mcp_tool`.
Pass `allowed_tools=("knolo_search", "knolo_get")` to expose only a narrow
tool subset to a DSPy program. Always enter `stdio_client(...)` and
`ClientSession(...)` with `async with` so the stdio subprocess closes cleanly.

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

Verification checks the image bytes, the state root, and the policy root.
`SATISFIED`, on the KAR tools, means evidence requirements were met. A receipt
is an integrity check. It does not mean a claim is proven.

## Run the offline smoke tests

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node --test examples/dspy/smoke.mjs
```

To run the Python DSPy smoke test (Python 3.10 or newer, pinned `dspy==3.5.1`
and `mcp==1.29.0`, no LLM key):

```bash
python -m pip install -r examples/dspy/requirements.txt
python examples/dspy/smoke.py
```

When `KNOLO_MCP_CONFIG` is unset, `smoke.py` mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary config against the
local workspace server. You can also pass an explicit fixture config and
command overrides, matching the repository CI pattern:

```bash
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/dspy/smoke.py
```

Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to run the published npm package:

```bash
npx -y @knolo/mcp@0.2.7 --config "$KNOLO_MCP_CONFIG"
```

Both smoke scripts verify the four core tools (and absence of graph tools),
run `knolo_search` and `knolo_verify`, check the written
`openclaw-knolo-query-v1` receipt on disk, and verify fail-closed rejection on
missing config, relative config, unwritable `auditDir` (`AUDIT_UNAVAILABLE`),
and tampered image digests (`IMAGE_INVALID`). `smoke.py` executes `knolo_search`
and `knolo_verify` directly through `dspy.Tool.from_mcp_tool` and checks narrow
tool wrapping (`knolo_search`, `knolo_get`).

## Optional live ReAct agent

`agent.py` wires the wrapped DSPy tools into `dspy.ReAct`. Configure a model
and provider credentials explicitly in the host environment:

```bash
export KNOLO_MCP_CONFIG=/absolute/knolo-mcp.json
export DSPY_MODEL=openai/gpt-4o-mini
python examples/dspy/agent.py --question "What is the enterprise refund window?"
```

Pass `--narrow` to expose only `knolo_search` and `knolo_get`.

## Related

- [DSPy integration](../../docs/integrations/dspy.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## License

Apache-2.0
