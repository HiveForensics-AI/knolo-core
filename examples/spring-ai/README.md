# Spring AI

MCP client config for [Spring AI](https://docs.spring.io/spring-ai/reference/api/mcp/mcp-client-boot-starter-docs.html)
(`spring-ai-starter-mcp-client`). The Knolo MCP server runs locally over stdio
and does not call a model or read an API key. Spring AI owns the model.

## Dependency

Add the Spring AI MCP Client Boot Starter to your Spring Boot application:

```xml
<dependency>
  <groupId>org.springframework.ai</groupId>
  <artifactId>spring-ai-starter-mcp-client</artifactId>
</dependency>
```

## Configuration

Place [`application.yml`](application.yml) and
[`mcp-servers-config.json`](mcp-servers-config.json) under
`src/main/resources/`:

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

Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP
config pointing at pinned local Knowledge Images. Every path inside
`knolo-mcp.json` (`path`, `policyPath`, `auditDir`) must also be an absolute
path accessible to the JVM host or container. A missing or relative path fails
closed. Node 20+ and `npx` must be on the `PATH` used by the Spring Boot
process.

`@knolo/mcp@0.2.7` uses stdio transport only. It does not listen on a port and
has no SSE or Streamable HTTP URL.

## Wiring into `ChatClient`

With `spring.ai.mcp.client.toolcallback.enabled: true`, Spring AI registers a
`ToolCallbackProvider` bean covering the tools discovered from
`mcp-servers-config.json`:

```java
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.tool.ToolCallbackProvider;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class KnoloMcpConfiguration {
  @Bean
  public ChatClient chatClient(
      ChatClient.Builder builder,
      ToolCallbackProvider toolCallbackProvider) {
    return builder
        .defaultToolCallbacks(toolCallbackProvider.getToolCallbacks())
        .build();
  }
}
```

A Spring Boot stdio MCP client process is shared across requests. `agentId` in
`knolo-mcp.json` identifies the caller for every request handled by that
process; this example does not add per-user caller identities.

## Offline verification scope

Live Spring Boot / JVM execution was not run in this offline Node-only
environment. The smoke test below validates `application.yml` and
`mcp-servers-config.json` and drives the workspace `@knolo/mcp` stdio server
directly against pinned Knowledge Images.

## Receipts and citations

`knolo_search` writes an `openclaw-knolo-query-v1` receipt (`qr_...`) per
searched mount before returning hits. To export, verify, and emit a
`knolo-verified-answer-v1` citation object offline:

```bash
npx -y @knolo/cli@6.2.14 receipt export <receipt-id> --config /absolute/knolo-mcp.json --out ./bundle.json
npx -y @knolo/cli@6.2.14 receipt verify ./bundle.json --pack /absolute/knowledge.v5
npx -y @knolo/cli@6.2.14 receipt cite ./bundle.json --pack /absolute/knowledge.v5
```

A receipt is an integrity check. It does not mean a claim is proven.
Verification checks the pinned image bytes, the state root, and the policy root.
An unwritable `auditDir` returns `AUDIT_UNAVAILABLE` and no hits.

## Smoke test

From the repository root, after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/spring-ai/smoke.mjs
```

`smoke.mjs` validates `application.yml` and `mcp-servers-config.json`, mounts
two pinned V5 Knowledge Images ([`examples/glama`](../glama/README.md) and a
temporary service-policy fixture), drives `@knolo/mcp` over stdio through
`initialize`, `tools/list`, `knolo_status`, `knolo_verify`, `knolo_search`, and
`knolo_get`, confirms per-pack `qr_` receipts match hits and on-disk audit
records, runs offline `knolo receipt export`/`verify`/`cite`
(`knolo-verified-answer-v1`), confirms tampered bundles and mismatched packs
fail closed, and confirms missing configs, tampered pins, and unwritable
`auditDir` fail closed. It does not call `npx`, Maven, a JVM, a model, or the
network.

## Related

- [Spring AI integration](../../docs/integrations/spring-ai.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md)
- [Portable receipt bundle guide](../../docs/guides/receipt-bundle.md)
- [Verified answer guide](../../docs/guides/verified-answer.md)

---

## License

Apache-2.0
