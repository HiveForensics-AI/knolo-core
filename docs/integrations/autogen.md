# AutoGen / AG2

AutoGen (`autogen-agentchat` and `autogen-ext[mcp]`) and AG2 (`ag2`) Python
agents can read a pinned Knolo V5 Knowledge Image either through
`@knolo/mcp@0.2.7` over stdio or through the local `knolo` Python V5 runtime.
The example is [`examples/autogen`](../../examples/autogen/README.md). Knolo
does not call a model and does not read an API key. The host owns the model.

## MCP stdio path (AutoGen `autogen-ext[mcp]`)

Install the pinned optional dependencies for a live AutoGen run:

```bash
python -m pip install -r examples/autogen/requirements.txt
```

Set `KNOLO_MCP_CONFIG` to the absolute path of a `knolo-mcp.json` file that
pins a local V5 Knowledge Image, policy, and `auditDir`. The published stdio
pin in [`examples/autogen/mcp.json`](../../examples/autogen/mcp.json) is:

```bash
npx -y @knolo/mcp@0.2.7 --config /absolute/knolo-mcp.json
```

[`examples/autogen/server.py`](../../examples/autogen/server.py) validates that
`KNOLO_MCP_CONFIG` is absolute and constructs
`autogen_ext.tools.mcp.StdioServerParams`.
[`examples/autogen/agent.py`](../../examples/autogen/agent.py) exposes
`build_autogen_mcp_agent(model_client, config)` using `mcp_server_tools` and
`AssistantAgent`.

The server speaks stdio only and does not listen on a port. A missing or
relative config path fails closed. A hash, state-root, or policy-root mismatch
exits with `IMAGE_INVALID` before accepting the MCP connection.

## Local Python runtime path (AutoGen and AG2)

For deployments that prefer pure-Python read-only access without Node.js on the
agent runtime path, `PinnedKnoloToolkit` in
[`examples/autogen/agent.py`](../../examples/autogen/agent.py) wraps the
`knolo` V5 Python runtime (`packages/core-python`). Every call verifies both
the file SHA-256 digest and the V5 `stateRoot` fail-closed before serving
`knolo_status`, `knolo_verify`, `knolo_search`, or `knolo_get`.

Pass `toolkit.as_callables()` to AutoGen `AssistantAgent(tools=...)` or call
`register_ag2_tools(caller_agent, executor_agent, toolkit)` for AG2 agents.

## Tools and receipts

Without a `kar` block, `@knolo/mcp@0.2.7` exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. With a `kar` block, it also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt to `auditDir` before
returning hits. A receipt is an integrity check; it does not mean a claim is
proven. Verification checks image bytes, state root, and policy root. A policy
denial returns `ACCESS_DENIED`. An unwritable `auditDir` returns
`AUDIT_UNAVAILABLE` and no hits.

## Offline smoke test

From a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
python examples/autogen/smoke.py
```

The smoke test runs completely offline without an LLM API key. It checks
`mcp.json`, verifies `PinnedKnoloToolkit` against `examples/glama/demo.v5`
(including fail-closed checks on tampered SHA-256, tampered `stateRoot`, and
corrupted `.v5` bytes), drives the local `@knolo/mcp` stdio server end to end
(`tools/list`, `knolo_status`, `knolo_verify`, `knolo_search` + receipt file,
`knolo_get`), and confirms missing config, relative config, tampered digest,
tampered image bytes, and unwritable `auditDir` (`AUDIT_UNAVAILABLE`) all fail
closed.

Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Python runtime scope is
documented in the [`knolo` Python README](../../packages/core-python/README.md).
