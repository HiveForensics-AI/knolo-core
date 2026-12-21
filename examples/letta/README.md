# letta

One [Letta Agent SDK](https://docs.letta.com/agent-sdk/mcp) host process reads a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.4`. The server is stdio only. The host owns the model and Letta agent session. Knolo does not call a model and does not read an API key.

`@letta-ai/letta-agent-sdk@0.8.93` attaches session-scoped MCP servers through `mcpServers` on `client.createSession()` or `client.resumeSession()`. Tools discovered from the `knolo` server entry are exposed under the `mcp__knolo__` namespace (`mcp__knolo__knolo_search`, `mcp__knolo__knolo_get`, `mcp__knolo__knolo_verify`, `mcp__knolo__knolo_status`) and can be scoped with `allowedTools: ['mcp__knolo__*']`. A search returns hits and writes an `openclaw-knolo-query-v1` receipt before returning results.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met. A receipt is an integrity check. It does not mean a claim is proven.

Search keeps each remaining term as a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped.

## Offline smoke (no model or Letta server)

`@letta-ai/letta-agent-sdk@0.8.93` keeps its `connectMcpServers` helper internal (package exports expose only `.` and `./client`), and opening a session requires either Letta Cloud (`LETTA_API_KEY`) or a `@letta-ai/letta-code` app-server harness. Because the SDK cannot start MCP tools standalone without a Letta harness, `smoke.mjs` falls back to the direct stdio JSON-RPC pattern from [`examples/mcp-stdio-client`](../mcp-stdio-client/README.md) while reusing the exact `mcpServers.knolo` config built by [`config.mjs`](config.mjs).

From the repository root, with `@knolo/core` and `@knolo/mcp` already built:

```bash
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
node examples/letta/smoke.mjs
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to launch the published server instead:

```bash
npx -y @knolo/mcp@0.2.4 --config "$KNOLO_MCP_CONFIG"
```

The smoke verifies:

1. Missing or relative `KNOLO_MCP_CONFIG` fails closed in both `config.mjs` and the spawned MCP server.
2. `tools/list` exposes `knolo_get`, `knolo_search`, `knolo_status`, and `knolo_verify` (and no graph tools when no `kar` block is configured).
3. `knolo_status`, `knolo_search` for `enterprise refunds`, on-disk `openclaw-knolo-query-v1` receipt creation, `knolo_verify`, and exact byte-range retrieval through `knolo_get` all succeed without calling a model.
4. An unwritable `auditDir` fails closed with `AUDIT_UNAVAILABLE` and returns no hits.

## Run a live Letta Agent SDK session

Requires Node.js 22.19 or newer (`@letta-ai/letta-agent-sdk@0.8.93`) and either a Letta Cloud API key or a local `@letta-ai/letta-code` harness:

```bash
npm install --prefix examples/letta
export KNOLO_MCP_CONFIG="/absolute/path/knolo-mcp.json"
export LETTA_API_KEY="your-letta-api-key"
# Optional: reuse an existing agent instead of creating a new one
# export LETTA_AGENT_ID="agent-..."
node examples/letta/session.mjs
```

`session.mjs` attaches `mcpServers.knolo` for the lifetime of the session, asks one question, and prints the cited answer with any `qr_` receipt IDs observed in the turn.

The integration page is [docs/integrations/letta.md](../../docs/integrations/letta.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
