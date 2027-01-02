# mcp-go (mark3labs/mcp-go)

Go MCP stdio client example using
[`github.com/mark3labs/mcp-go`](https://github.com/mark3labs/mcp-go)
(`client.NewStdioMCPClient`) with `@knolo/mcp@0.2.7`. Knolo does not call a
model and does not read a model API key. Your Go application owns any model
calls.

## Configuration

[`mcp-config.json`](mcp-config.json) pins the stdio server command:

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

[`go.mod`](go.mod) and [`main.go`](main.go) show a Go stdio client that
validates `KNOLO_MCP_CONFIG` with `filepath.IsAbs` (failing closed on
missing or relative paths), spawns `@knolo/mcp@0.2.7`, runs `Initialize`,
`ListTools`, `knolo_verify`, and `knolo_search`, and prints cited JSON
results.

To run the Go client yourself (requires Go 1.25.5+ and module download access):

```bash
export KNOLO_MCP_CONFIG=/absolute/knolo-mcp.json
cd examples/mcp-go && go mod tidy && go run .
```

To point the Go client at the local workspace server instead of `npx`, set
`KNOLO_MCP_COMMAND=node` and
`KNOLO_MCP_ARGS='["/absolute/path/to/packages/mcp/bin/knolo-mcp.mjs"]'`.

## Offline Smoke Test (Zero Network, No Go Toolchain Required)

From the repository root, after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/mcp-go/smoke.mjs
```

`smoke.mjs` validates `mcp-config.json`, `go.mod`, and `main.go`, confirms
fail-closed checks (missing config, relative `--config`, tampered `sha256`
pin, tampered image bytes, and unwritable `auditDir` returning
`AUDIT_UNAVAILABLE` with zero hits), and drives workspace
`packages/mcp/bin/knolo-mcp.mjs` (`packages/mcp/dist/cli.js`) over stdio
against [`examples/glama`](../glama/README.md). It does not invoke `go`, does
not call `npx`, does not contact the network, and does not call a model.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [mcp-go integration](../../docs/integrations/mcp-go.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
