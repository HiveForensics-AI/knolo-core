# Streamlit Agent App

Local Python app integration connecting [Streamlit](https://streamlit.io/) to a pinned Knolo Knowledge Image via `@knolo/mcp@0.2.6` over stdio.

## Files

- [`mcp_config.json`](mcp_config.json) — pinned `@knolo/mcp@0.2.6` stdio server config
- [`streamlit_knolo_app.py`](streamlit_knolo_app.py) — Streamlit UI querying a pinned `.v5` image and displaying its `qr_` audit receipt ID
- [`smoke.mjs`](smoke.mjs) — offline smoke test validating config, Python app contract, live `@knolo/mcp` stdio calls (`knolo_status`, `knolo_verify`, `knolo_search`), receipt pin match, and fail-closed startup on missing config

## Configuration

```bash
pip install streamlit
export KNOLO_MCP_CONFIG=/absolute/knolo-mcp.json
streamlit run examples/streamlit-mcp/streamlit_knolo_app.py
```

## Offline smoke test

From the repository root, after building `@knolo/core` and `@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/streamlit-mcp/smoke.mjs
```

No Streamlit runtime or network connection is needed for `smoke.mjs`.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md)

---

## Related

- [Streamlit Agent App integration](../../docs/integrations/streamlit-mcp.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

## License

Apache-2.0
