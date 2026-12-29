# voltagent

One [VoltAgent](https://github.com/VoltAgent/voltagent) (`@voltagent/core`) process reads a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.5`. The server is stdio only. VoltAgent owns the model. This example does not call one, and it does not read an API key.

`MCPConfiguration` starts `knolo-mcp` over stdio and exposes agent-ready `Tool` objects via `getTools()`. A search returns hits and an `openclaw-knolo-query-v1` receipt id. The fixture has no pinned graph, so the server exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met. A receipt is an integrity check. It does not mean a claim is proven.

Search keeps each remaining term as a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped.

## Run the offline smoke

From the repository root, with `@knolo/core` and `@knolo/mcp` already built. Node.js 22 or newer:

```bash
npm ci --prefix examples/voltagent
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
node --experimental-strip-types examples/voltagent/smoke.ts
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to start the published server instead:

```bash
npx -y @knolo/mcp@0.2.5 --config "$KNOLO_MCP_CONFIG"
```

The smoke lists the four tools from `mcp.getTools()`, checks that the graph tools are absent, then invokes `knolo_search` for `enterprise refunds`. It expects the refunds excerpt and a `qr_` receipt id written under `auditDir`.

A second `MCPConfiguration` session uses the same fixture config to play the receiving agent. It calls `knolo_verify` and reads the cited byte range with `knolo_get`. In the output, `quoteCheck.imageVerified` and `quoteCheck.originalMatches` are `true`. Editing "30 days" to "14 days" makes `quoteCheck.editedMatches` `false`. Both sessions call tools directly without a model.

A host that does call a model passes the tools returned by `await mcp.getTools()` to a VoltAgent `Agent` (`tools: await mcp.getTools()`), and calls `await mcp.disconnect()` on shutdown. That model call stays outside this repository.

The integration page is [docs/integrations/voltagent.md](../../docs/integrations/voltagent.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
