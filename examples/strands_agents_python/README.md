# strands_agents_python

One [Strands Agents SDK](https://github.com/strands-agents/harness-sdk) Python client reads a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.6`. The server is stdio only. The host owns the model. This example does not call one, and it does not read an API key.

`MCPClient` with `stdio_client` and `StdioServerParameters` starts `knolo-mcp`. A search returns hits and an `openclaw-knolo-query-v1` receipt id. The fixture has no pinned graph, so the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met. A receipt is an integrity check. It does not mean a claim is proven.

The TypeScript example is [`examples/strands_agents_js`](../strands_agents_js/README.md).

## Run the offline smoke

From the repository root. Python 3.12 (or 3.10+). Build `@knolo/core` and `@knolo/mcp` before running:

```bash
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
python -m pip install -r examples/strands_agents_python/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/strands_agents_python/smoke.py
```

On Windows PowerShell, `python` may be the Microsoft Store stub. Use `py -3.12` and set the same variables:

```powershell
py -3.12 -m pip install -r examples/strands_agents_python/requirements.txt
$config = (node examples/google_adk_python/prepare-fixture.mjs).Trim()
$env:KNOLO_MCP_CONFIG = $config
$env:KNOLO_MCP_COMMAND = "node"
$mcp = (Resolve-Path "packages\mcp\bin\knolo-mcp.mjs").Path
$env:KNOLO_MCP_ARGS = ConvertTo-Json -Compress -InputObject @($mcp)
py -3.12 examples/strands_agents_python/smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to start the published server instead:

```bash
npx -y @knolo/mcp@0.2.6 --config "$KNOLO_MCP_CONFIG"
```

The smoke lists `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`, checks that the graph tools are absent, searches for `enterprise refunds`, verifies the `openclaw-knolo-query-v1` receipt on disk, and calls `knolo_verify` against the returned `imageId`. It also points the server at an unwritable audit directory and checks that `knolo_search` returns `AUDIT_UNAVAILABLE`.

A host that does call a model calls `knolo_agent()` or passes `knolo_client()` in `Agent(tools=[knolo_client()])`. That call stays outside this repository.

The integration page is [docs/integrations/strands-agents.md](../../docs/integrations/strands-agents.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
