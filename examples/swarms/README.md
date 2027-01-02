# swarms

One [Swarms](https://github.com/kyegomez/swarms) Python `MCPManager` client reads a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.6`. The server is stdio only. The host owns the model. This example does not call one, and it does not read an API key.

`MCPConnection` with `transport="stdio"` and `MCPManager` starts `knolo-mcp`. A search returns hits and an `openclaw-knolo-query-v1` receipt id. The fixture has no pinned graph, so the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met. A receipt is an integrity check. It does not mean a claim is proven.

## Run the offline smoke

From the repository root. Python 3.12 (or 3.10+). Build `@knolo/core` and `@knolo/mcp` before running:

```bash
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
python -m pip install -r examples/swarms/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/swarms/smoke.py
```

On Windows PowerShell, use `py -3.12` and set the same variables:

```powershell
py -3.12 -m pip install -r examples/swarms/requirements.txt
$config = (node examples/google_adk_python/prepare-fixture.mjs).Trim()
$env:KNOLO_MCP_CONFIG = $config
$env:KNOLO_MCP_COMMAND = "node"
$mcp = (Resolve-Path "packages\mcp\bin\knolo-mcp.mjs").Path
$env:KNOLO_MCP_ARGS = ConvertTo-Json -Compress -InputObject @($mcp)
py -3.12 examples/swarms/smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to start the published server instead:

```bash
npx -y @knolo/mcp@0.2.6 --config "$KNOLO_MCP_CONFIG"
```

The smoke lists `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`, checks that the graph tools are absent, searches for `enterprise refunds`, verifies the `openclaw-knolo-query-v1` receipt on disk, and calls `knolo_verify` against the returned `imageId`. It also points the server at an unwritable audit directory and checks that `knolo_search` returns `AUDIT_UNAVAILABLE`, and confirms that a mismatched image SHA-256 makes `knolo-mcp` exit with `IMAGE_INVALID` before printing `serving stdio`.

A host that does call a model calls `knolo_agent()` or passes `knolo_connection()` as `Agent(..., mcp_config=knolo_connection())`. That call stays outside this repository.

The integration page is [docs/integrations/swarms.md](../../docs/integrations/swarms.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
