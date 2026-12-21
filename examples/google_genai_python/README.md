# google_genai_python

An example connecting the official [Google GenAI Python SDK](https://github.com/googleapis/python-genai) (`google-genai`) to a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.5` over stdio. The host owns the Gemini model. The default smoke does not call a model and needs no API key.

[`server.py`](server.py) builds `StdioServerParameters` from `KNOLO_MCP_CONFIG`, wires a live MCP `ClientSession` into `google.genai.types.GenerateContentConfig(tools=[session])`, and maps MCP tool schemas into public `google.genai.types.FunctionDeclaration` objects. A search returns hits and an `openclaw-knolo-query-v1` receipt id.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met.

## Run the offline smoke

Python 3.11 or newer, from the repository root with `@knolo/core` and `@knolo/mcp` already built:

```bash
python -m pip install -r examples/google_genai_python/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/google_genai_python/smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to start the published server instead:

```bash
npx -y @knolo/mcp@0.2.5 --config "$KNOLO_MCP_CONFIG"
```

The offline smoke verifies:

- Only the four read-only V5 tools (`knolo_get`, `knolo_search`, `knolo_status`, `knolo_verify`) are exposed when no `kar` block is pinned.
- `google.genai.types.GenerateContentConfig(tools=[session])` accepts the live MCP `ClientSession`, and all four tool input schemas build valid `google.genai.types.FunctionDeclaration` objects.
- `knolo_search` returns the expected refunds excerpt and writes an `openclaw-knolo-query-v1` receipt to `auditDir`.
- `knolo_get` fetches the returned `objectId` and `knolo_verify` passes.
- Pointing `auditDir` at an unwritable path fails closed with `AUDIT_UNAVAILABLE`.

## Optional live Gemini run

To send a real request through `google-genai` with automatic MCP tool calling, set `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`, default `gemini-2.5-flash`) and pass `--live`:

```bash
export GEMINI_API_KEY="your-key"
python examples/google_genai_python/smoke.py --live
```

The integration page is [docs/integrations/google-genai.md](../../docs/integrations/google-genai.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
