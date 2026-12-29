# Litestar + Knolo MCP (stdio)

Run a Litestar integration backed by pinned Knolo V5 Knowledge Images over stdio using `@knolo/mcp@0.2.6`.

## Files

- `mcp_stdio.py`: zero-dependency stdio JSON-RPC 2.0 MCP client pinned to `@knolo/mcp@0.2.6`.
- `controller.py`: Litestar adapter exposing verified status, search, and pin verification with fail-closed error handling (no chunk-text leakage on audit or pin errors).
- `smoke.mjs`: offline end-to-end smoke test against `@knolo/core` and `@knolo/mcp`, verifying `qr_` receipts, `knolo_verify`, and fail-closed `AUDIT_UNAVAILABLE` + bad-pin refusal.

## Configuration

```bash
export KNOLO_MCP_CONFIG=/abs/path/to/knolo-mcp.json
```

Transport is strictly stdio; no Knolo MCP HTTP daemon is started.

## Offline smoke test

```bash
node examples/litestar/smoke.mjs
```

## Receipt integrity

A receipt is an integrity check. It does not mean a claim is proven.

## License

Apache-2.0
