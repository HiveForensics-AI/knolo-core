# Gradio MCP Client

Python web UI integration connecting [Gradio](https://www.gradio.app/) to a pinned local Knolo Knowledge Image via `@knolo/mcp@0.2.6` over stdio.

## Files

- [`mcp_config.json`](mcp_config.json) — pinned `@knolo/mcp@0.2.6` stdio server config
- [`gradio_knolo_app.py`](gradio_knolo_app.py) — local Gradio interface running read-only `knolo_search` queries and displaying the `qr_` audit receipt ID
- [`smoke.mjs`](smoke.mjs) — offline smoke test verifying config, Python app contract, live `@knolo/mcp` stdio calls (`knolo_status`, `knolo_verify`, `knolo_search`), receipt pin match, and fail-closed startup on missing config

## Configuration

```bash
pip install gradio
export KNOLO_MCP_CONFIG=/absolute/knolo-mcp.json
python examples/gradio-mcp/gradio_knolo_app.py
```

## Offline smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/gradio-mcp/smoke.mjs
```

No Gradio server or network access is needed to run `smoke.mjs`.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Gradio MCP Client integration](../../docs/integrations/gradio-mcp.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0
