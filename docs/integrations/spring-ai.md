# Spring AI

Spring AI can launch the published Knolo MCP server over stdio using
`spring-ai-starter-mcp-client`. The examples are
[`examples/spring-ai/application.yml`](../../examples/spring-ai/application.yml)
and
[`examples/spring-ai/mcp-servers-config.json`](../../examples/spring-ai/mcp-servers-config.json).
Knolo does not call a model and does not read an API key. Spring AI owns the
model.

Add `org.springframework.ai:spring-ai-starter-mcp-client` to your Spring Boot
application, then configure `src/main/resources/application.yml`:

```yaml
spring:
  ai:
    mcp:
      client:
        enabled: true
        type: SYNC
        toolcallback:
          enabled: true
        stdio:
          servers-configuration: classpath:mcp-servers-config.json
```

Add `src/main/resources/mcp-servers-config.json`:

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.7", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

Inject the auto-configured `ToolCallbackProvider` bean into `ChatClient.Builder`
via `.defaultToolCallbacks(toolCallbackProvider.getToolCallbacks())`.

Replace `/absolute/knolo-mcp.json` with the absolute path of a Knolo MCP config
pointing at pinned local Knowledge Images. Every mount `path`, `policyPath`,
and `auditDir` in that config must be an absolute path accessible to the JVM
process or container. A missing or relative path fails closed. `npx` and Node
20+ must be on the `PATH` used by the Spring Boot process. `@knolo/mcp@0.2.7`
is the npm release. The server uses stdio only: it does not listen on a port
and has no SSE or Streamable HTTP URL.

## Security and verification boundaries

A Spring Boot stdio MCP process is shared across application requests.
`agentId` in `knolo-mcp.json` is the caller for every request sent through that
client; this page does not add per-user caller identities.

A mount without a `kar` block exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins,
policy, and the audit directory stay in the config file. Tool arguments cannot
set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns
hits. Each hit carries an `imageId`, `objectId`, `stateRoot`, and `receiptId`
(`qr_...`). Use `knolo receipt export`, `knolo receipt verify`, and
`knolo receipt cite` to produce a `knolo-verified-answer-v1` citation object
offline (see [Portable receipt bundle](../guides/receipt-bundle.md) and
[Verified answer](../guides/verified-answer.md)).

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the image bytes, the state root, and the policy root. The
server does not download images, write knowledge, or call a model. An
unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

## Offline smoke test

From a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/spring-ai/smoke.mjs
```

Live Spring Boot / JVM execution was not run in this offline Node-only
environment; the smoke test validates `application.yml` and
`mcp-servers-config.json` and exercises `@knolo/mcp` over stdio with pinned
local packs. Server configuration is documented in the
[`@knolo/mcp` README](../../packages/mcp/README.md). Additional example notes
are in [`examples/spring-ai/README.md`](../../examples/spring-ai/README.md).
