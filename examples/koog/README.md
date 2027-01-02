# Koog

MCP stdio wiring for [JetBrains Koog](https://github.com/JetBrains/koog), the
Kotlin AI agent framework. Koog ships an MCP client, so a Koog `AIAgent` mounts
a pinned Knolo Knowledge Image without a wrapper. The server speaks stdio, does
not open a port, and needs no API key.

## Configuration

Koog launches MCP servers it discovers from `mcp.json`. The sample is
[`mcp.json`](mcp.json):

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.5", "--config", "/absolute/path/to/knolo-mcp.json"]
    }
  }
}
```

Replace `/absolute/path/to/knolo-mcp.json` with the absolute path to the Knolo
MCP config that pins your Knowledge Image. A missing or relative path fails
closed. `npx` and Node 20+ must be on the `PATH` Koog inherits. Pin the version
(`@knolo/mcp@0.2.5`) so the tool surface cannot drift under a running agent.

The `--config` file names the image, its pin, and the readers allowed to see
it:

```json
{
  "agentId": "koog",
  "auditDir": "/absolute/path/to/audit",
  "mounts": [
    {
      "id": "glama-demo",
      "path": "/absolute/path/to/demo.v5",
      "sha256": "69623ebe0cc8b4b8d70467009c5e7ba7bb3251e483c6c062cf5af7f4a752d558",
      "stateRoot": "sha256-84747c00bf81dd61100b611bcd7fd6d19587146ba47db0bc3f31fe95a7b01f1e",
      "policyPath": "/absolute/path/to/policy.json",
      "agents": ["koog"],
      "principal": "mcp:reader"
    }
  ]
}
```

See [Share a box image and mount it](../../docs/guides/pack-share-mount.md) for
building an image and pinning it. The values above match the demo image in
[`examples/glama`](../glama/README.md).

## Kotlin usage

[`KnoloMcpExample.kt`](KnoloMcpExample.kt) starts the server as a child process
and hands its tools to a Koog agent:

```kotlin
val process = ProcessBuilder(
    "npx", "-y", "@knolo/mcp@0.2.5", "--config", KNOLO_MCP_CONFIG,
).start()

val registry = McpToolRegistryProvider.fromTransport(
    transport = defaultStdioTransport(process),
    name = "knolo",
    version = "0.2.5",
)

val agent = AIAgent(
    promptExecutor = executor,
    llmModel = OpenAILLMClient.Models.Chat.Gpt4o,
    toolRegistry = registry,
    systemPrompt = "Answer from the mounted Knolo image; cite the objectIds you read.",
)
```

`defaultStdioTransport(process)` connects the MCP client to the child's
stdin/stdout. Keep the process's stderr readable — it is where server
diagnostics go. The snippet is illustrative: `kotlinc` was **not** run on this
repository, so it is not compile-checked here. The stdio contract it depends on
is verified by the smoke test below.

## Smoke test

From the repository root, after building the workspace packages:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/koog/smoke.mjs
```

`smoke.mjs` validates `mcp.json`, mounts the pinned demo image in
[`examples/glama`](../glama/README.md) with a temporary `knolo-mcp.json`, and
drives the workspace `@knolo/mcp` binary over stdio JSON-RPC. It asserts
`initialize`, `tools/list`, `knolo_status`, `knolo_search`, `knolo_get`, and
`knolo_verify`, checks that a receipt appears in `auditDir`, and confirms a
missing config fails closed. It exits `0` only when every check passes. It does
not call `npx`, does not contact the network, and does not compile Kotlin — it
verifies the live stdio contract that `mcp.json` and `KnoloMcpExample.kt`
configure.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. All Knolo
tools are read-only.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details
- [Share a box image and mount it](../../docs/guides/pack-share-mount.md)
- [`examples/mcp-stdio-client`](../mcp-stdio-client/README.md) for a
  framework-neutral stdio client

---

## License

Apache-2.0
