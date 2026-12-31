# autogen

One [AutoGen (`autogen-ext`)](https://microsoft.github.io/autogen/stable/user-guide/agentchat-user-guide/tutorial/tools.html) process reads a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.7`. The server is stdio only. The host owns the model. This example does not call one, and it does not read an API key.

`mcp_server_tools` starts `knolo-mcp` with `StdioServerParams`. A search returns hits and an `openclaw-knolo-query-v1` receipt id. The fixture has no pinned graph, so the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.

Verification checks the image pin and policy. It does not decide that a claim is true. A receipt is an integrity check. It does not mean a claim is proven.

## Run the offline smoke

From the repository root, with `@knolo/core` and `@knolo/mcp` already built. Python 3.10 or newer:

```bash
python -m pip install -r examples/autogen/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/autogen/smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to start the published server instead:

```bash
npx -y @knolo/mcp@0.2.7 --config "$KNOLO_MCP_CONFIG"
```

The smoke lists the four tools, checks that the graph tools are absent, searches for `enterprise refunds`, reads the chunk with `knolo_get`, verifies the pinned image with `knolo_verify`, checks the `qr_` receipt on disk, verifies fail-closed rejection on a tampered SHA-256 pin and an unwritable audit directory (`AUDIT_UNAVAILABLE`), and confirms startup errors emit nothing on `stdout`.

Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
