# java_mcp_sdk

An example connecting the official [Java MCP SDK](https://github.com/modelcontextprotocol/java-sdk) (`io.modelcontextprotocol.sdk:mcp:2.2.1`) to a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.5` over stdio. The host owns any model. This smoke does not call a model and needs no API key.

[`KnoloMcpSmoke.java`](src/main/java/dev/knolo/examples/KnoloMcpSmoke.java) connects via `ServerParameters`, `StdioClientTransport`, and `McpClient.sync(...)` using `KNOLO_MCP_CONFIG`. A search returns hits and an `openclaw-knolo-query-v1` receipt id.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met.

## Run the offline smoke

Java 21 or newer and Maven 3.9+, from the repository root with `@knolo/core` and `@knolo/mcp` already built:

```bash
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
mvn -f examples/java_mcp_sdk/pom.xml -q compile exec:java
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to launch the published server instead:

```bash
npx -y @knolo/mcp@0.2.5 --config "$KNOLO_MCP_CONFIG"
```

The offline smoke verifies:

- Only the four read-only V5 tools (`knolo_get`, `knolo_search`, `knolo_status`, `knolo_verify`) are exposed when no `kar` block is pinned.
- `knolo_search` returns the expected refunds excerpt and writes an `openclaw-knolo-query-v1` receipt to `auditDir`.
- `knolo_get` fetches the returned `objectId` and `knolo_verify` passes with matching `stateRoot`.
- Pointing `auditDir` at an unwritable path inside an isolated temporary directory fails closed with `AUDIT_UNAVAILABLE`.

The integration page is [docs/integrations/java-mcp-sdk.md](../../docs/integrations/java-mcp-sdk.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0

The standalone smoke waits for both stdio clients to close before it removes
the temporary audit config and stops Reactor's shared schedulers. When using
the client in a long-lived host, leave scheduler shutdown to the application.
To check cleanup, run the smoke without Maven's `-q` flag. It should exit
without warnings about lingering threads.
