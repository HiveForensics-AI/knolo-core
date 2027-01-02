# Dyad

[Dyad](https://github.com/dyad-sh/dyad) supports native stdio MCP servers in its **Add Plugin** dialog (Transport `stdio`), launched via `StdioClientTransport` from `@modelcontextprotocol/sdk`. The example is [`examples/dyad`](../../examples/dyad/README.md). Knolo's server speaks stdio and does not call a model or read an API key. A chat reply belongs to Dyad and its configured model.

```bash
npx -y @knolo/mcp@0.2.6 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.6` is the npm release. A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller.

In the Dyad dialog, set `Transport` to `stdio`, `Command` to `npx` (`npx.cmd` on Windows), and paste `Args` as a JSON array of strings. Dyad's Args field parses valid JSON string arrays directly, which preserves Windows paths containing spaces; plain space-separated text is split on single spaces without quote grouping. `server.json` is the `CreateMcpServer` input shape (`name`, `transport`, `command`, `args`, `enabled`).

## What a search returns

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. Each hit carries an object id and the image state root. The offline smoke checks the published pin, checks the stdio transport options shape, verifies fail-closed exit on a missing config, and runs status, search, get, and verify against a fixture image. Unquoted stopwords and terms shorter than 3 characters are dropped. The smoke does not call a model and does not start Dyad.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root. A policy denial returns `ACCESS_DENIED`. An unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits. A hash, state-root, or policy-root mismatch stops the server before it accepts the MCP connection.

`SATISFIED` from `knolo_kar_evaluate` means the evidence requirements in the plan were met. It does not mean a claim is proven.

The server does not download images, write knowledge, or call a model.

## Node

Node.js 20 or newer:

```bash
node --test --test-isolation=none examples/dyad/server.test.mjs
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/dyad/smoke.mjs
```

Continuous integration runs the unit tests and starts `packages/mcp/bin/knolo-mcp.mjs` with Node so the job does not depend on a registry fetch of Knolo.
