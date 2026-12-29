# Quarkus LangChain4j

[Quarkus LangChain4j](https://docs.quarkiverse.io/quarkus-langchain4j/dev/mcp.html)
can launch `@knolo/mcp@0.2.7` over stdio and expose the pinned Knowledge Image
tools to any `@RegisterAiService` via `@McpToolBox("knolo")`. Knolo does not
listen on a port, does not call a model, and does not read API keys. Your
Quarkus application owns the LLM provider and credentials.

## Files

- [`application.properties`](application.properties) - Quarkus LangChain4j MCP
  stdio client configuration pinning `@knolo/mcp@0.2.7` and
  `/absolute/knolo-mcp.json`.
- [`KnoloAssistant.java`](KnoloAssistant.java) - `@RegisterAiService` interface
  binding `@McpToolBox("knolo")` with the receipt integrity system prompt.
- [`properties-validator.mjs`](properties-validator.mjs) - Zero-dependency
  validator confirming `application.properties` pins `@knolo/mcp@0.2.7` over
  stdio with an absolute config path and zero embedded secrets.
- [`smoke.mjs`](smoke.mjs) - Offline Node.js (`node:test`) smoke test requiring
  no JDK, no Maven download, no live LLM, and no network access.

## Setup in Quarkus

1. Add the `quarkus-langchain4j-mcp` extension to your Quarkus project.
2. Prepare a `knolo-mcp.json` whose image, policy, and audit directory paths
   are all absolute.
3. Copy [`application.properties`](application.properties) into
   `src/main/resources/application.properties` and replace
   `/absolute/knolo-mcp.json` with your absolute config path.
4. Annotate your AI service method with `@McpToolBox("knolo")` as shown in
   [`KnoloAssistant.java`](KnoloAssistant.java).

`npx` and Node 20+ must be on the `PATH` used by the Quarkus JVM process.

## Tools and receipts

Without a `kar` block, the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt to `auditDir` before
returning hits. A receipt is an integrity check; it does not mean a claim is
proven. A policy denial returns `ACCESS_DENIED`. An unwritable `auditDir`
returns `AUDIT_UNAVAILABLE` and no hits. A hash, state-root, or policy-root
mismatch exits with `IMAGE_INVALID` before accepting MCP connections.

## Offline smoke test

From the repository root, after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/quarkus-langchain4j/smoke.mjs
```

`smoke.mjs` runs strictly offline (`modelCalled: false`) against the pinned
[`examples/glama`](../glama/README.md) Knowledge Image.
