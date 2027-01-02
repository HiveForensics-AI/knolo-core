# Instructor (Python)

Structured-output integration pairing [Instructor](https://python.useinstructor.com/) Pydantic response models with pinned local Knolo Knowledge Images via `@knolo/mcp@0.2.6` over stdio.

## Files

- [`mcp_config.json`](mcp_config.json) — pinned `@knolo/mcp@0.2.6` stdio server config
- [`knolo_instructor_tool.py`](knolo_instructor_tool.py) — Pydantic `GroundedAnswer` schema enforcing `qr_<24hex>` receipt IDs plus fail-closed stdio evidence fetcher
- [`smoke.mjs`](smoke.mjs) — offline smoke test validating config, Python adapter contract, live `@knolo/mcp` JSON-RPC calls (`knolo_status`, `knolo_verify`, `knolo_search`), receipt pin match, and fail-closed startup on missing config

## Configuration

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.6", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Set `KNOLO_MCP_CONFIG` to an absolute path before calling `fetch_knolo_evidence`:

```bash
pip install instructor pydantic
export KNOLO_MCP_CONFIG=/absolute/knolo-mcp.json
python examples/instructor-python/knolo_instructor_tool.py
```

## Offline smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/instructor-python/smoke.mjs
```

No model API keys, network access, or hosted vector databases are required.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Instructor (Python) integration](../../docs/integrations/instructor-python.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0
