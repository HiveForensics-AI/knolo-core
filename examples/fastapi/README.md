# FastAPI + Knolo MCP (stdio)

Run a FastAPI service backed by pinned Knolo V5 Knowledge Images over stdio using `@knolo/mcp@0.2.6`.

## What this example includes

- `mcp_stdio.py`: zero-dependency Python stdio JSON-RPC 2.0 client that launches `@knolo/mcp@0.2.6` (`npx -y @knolo/mcp@0.2.6 --config <abs-path>`), completes the MCP handshake, and exposes `status()`, `search()`, `get()`, and `verify()`.
- `server.py`: FastAPI application factory (`create_app()`) exposing `/knolo/status`, `/knolo/search`, and `/knolo/verify`. Any audit or pin failure returns HTTP `503` without leaking chunk text.
- `smoke.mjs`: offline end-to-end smoke test that builds a V5 Knowledge Image, queries and verifies a `qr_` receipt through `mcp_stdio.py`, and verifies fail-closed behavior for an unwritable `auditDir` (`AUDIT_UNAVAILABLE`) and a mismatched `sha256` pin.

## Configuration

Set `KNOLO_MCP_CONFIG` to the absolute path of your `knolo-mcp.json`:

```bash
export KNOLO_MCP_CONFIG=/abs/path/to/knolo-mcp.json
```

Transport is strictly stdio; no Knolo MCP HTTP daemon is started.

## Install and run

```bash
pip install -r examples/fastapi/requirements.txt
uvicorn server:create_app --factory --app-dir examples/fastapi
```

## Offline smoke test

From the repository root (after building `@knolo/core` and `@knolo/mcp`):

```bash
node examples/fastapi/smoke.mjs
```

## Receipt integrity

A receipt is an integrity check. It does not mean a claim is proven.

## License

Apache-2.0
