# AutoGen / AG2 (Python)

Connect Microsoft AutoGen (`autogen-agentchat` / `autogen-ext[mcp]`) or AG2
(`ag2`) Python agents to a pinned Knolo V5 Knowledge Image through either:

1. **`@knolo/mcp@0.2.7` over stdio** via AutoGen `StdioServerParams` and
   `mcp_server_tools`.
2. **The local `knolo` Python V5 runtime** (`packages/core-python`) wrapped in
   `PinnedKnoloToolkit` as plain typed Python callables for AutoGen
   `AssistantAgent(tools=...)` or AG2 `register_for_llm` /
   `register_for_execution`.

The host owns the model. Importing [`server.py`](server.py) or
[`agent.py`](agent.py) does not spawn a server, does not connect to a network,
and does not call a model.

## Files

- [`mcp.json`](mcp.json) - Published `@knolo/mcp@0.2.7` stdio server pin.
- [`server.py`](server.py) - Config validation and `StdioServerParams` builder
  (fails closed on missing or relative paths).
- [`agent.py`](agent.py) - `PinnedKnoloToolkit` (Python V5 runtime with
  fail-closed SHA-256 and `stateRoot` checks), `build_autogen_mcp_agent(...)`
  for AutoGen `autogen-ext[mcp]`, and `register_ag2_tools(...)` for AG2.
- [`smoke.py`](smoke.py) - Offline smoke test covering both the Python runtime
  and `@knolo/mcp` stdio paths with zero live LLM calls.
- [`requirements.txt`](requirements.txt) - Optional pinned AutoGen packages for
  live host runs.

## Configuration

Use [`mcp.json`](mcp.json) or pass the same arguments to AutoGen
`StdioServerParams`:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": [
        "-y",
        "@knolo/mcp@0.2.7",
        "--config",
        "/absolute/knolo-mcp.json"
      ]
    }
  }
}
```

Replace `/absolute/knolo-mcp.json` with your absolute Knolo MCP config path.
A missing or relative path fails closed. A hash, state-root, or policy-root
mismatch exits with `IMAGE_INVALID` before serving.

## Run the offline smoke test

From the repository root, with Python 3.10+ and `@knolo/core`, `@knolo/tools`,
and `@knolo/mcp` built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
python examples/autogen/smoke.py
```

`smoke.py` does not require a live LLM API key or external pip downloads. It:

1. Validates `mcp.json` pins `@knolo/mcp@0.2.7` with an absolute config path
   and confirms relative `KNOLO_MCP_CONFIG` fails closed.
2. Runs `PinnedKnoloToolkit` against the pinned
   [`examples/glama`](../glama/README.md) V5 Knowledge Image (`knolo_status`,
   `knolo_verify`, `knolo_search`, `knolo_get`) and verifies fail-closed
   rejection on a tampered SHA-256 digest, a tampered `stateRoot`, and
   corrupted `.v5` bytes.
3. Drives the workspace `@knolo/mcp` stdio server (`initialize`, `tools/list`,
   `knolo_status`, `knolo_verify`, `knolo_search` with `openclaw-knolo-query-v1`
   receipt check, and `knolo_get`), and proves fail-closed rejection on missing
   config, relative config, tampered digest, tampered `.v5` bytes, and
   unwritable `auditDir` (`AUDIT_UNAVAILABLE`).

## Tools and receipts

Without a `kar` block, `@knolo/mcp` exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A receipt is an integrity check; it does
not mean a claim is proven. Verification checks image bytes, state root, and
policy root. A policy denial returns `ACCESS_DENIED`. An unwritable `auditDir`
returns `AUDIT_UNAVAILABLE` and no hits.

## Related

- [AutoGen / AG2 integration](../../docs/integrations/autogen.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)
- [`knolo` Python runtime](../../packages/core-python/README.md)

---

## License

Apache-2.0
