# Rig (0xPlaygrounds/rig)

Rust MCP stdio client example for [Rig](https://github.com/0xPlaygrounds/rig)
(`rig-core` + `rmcp`). The Knolo MCP server runs over stdio through
`@knolo/mcp@0.2.7` and does not call a model or read a model API key. Your Rig
application owns the model provider.

## Configuration

[`mcp.json`](mcp.json) records the pinned stdio command that `src/main.rs`
loads via `rmcp::transport::child_process::TokioChildProcess`:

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

[`Cargo.toml`](Cargo.toml) and [`src/main.rs`](src/main.rs) show how a Rust
Rig host reads `mcp.json`, enforces an absolute `KNOLO_MCP_CONFIG` path
(failing closed on missing or relative paths), spawns `@knolo/mcp@0.2.7` over
stdio, verifies the mounted Knowledge Image with `knolo_verify`, lists the four
read-only Knolo tools, and runs `knolo_search` without calling a model API.

To run the Rust binary yourself (requires Rust/Cargo and crates.io access to
fetch `rig-core` and `rmcp`):

```bash
export KNOLO_MCP_CONFIG=/absolute/knolo-mcp.json
cargo run --manifest-path examples/rig/Cargo.toml
```

To point the Rust binary at the local workspace server instead of `npx`, also
set `KNOLO_MCP_COMMAND=node` and
`KNOLO_MCP_ARGS='["/absolute/path/to/packages/mcp/bin/knolo-mcp.mjs"]'`.

## Offline Smoke Test (Zero Network, No Rust Toolchain Required)

From the repository root, after building `@knolo/core`, `@knolo/tools`, and
`@knolo/mcp`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/rig/smoke.mjs
```

`smoke.mjs` validates `mcp.json`, `Cargo.toml`, and `src/main.rs`, confirms
fail-closed startup on a missing config, a relative `--config` path, a tampered
`sha256` pin, and tampered image bytes, and drives the workspace
`packages/mcp/bin/knolo-mcp.mjs` (`packages/mcp/dist/cli.js`) server over
stdio against the pinned demo image in [`examples/glama`](../glama/README.md).
It checks `initialize`, `tools/list`, `knolo_status`, `knolo_verify`,
`knolo_search`, `knolo_get` citation retrieval, and the `openclaw-knolo-query-v1`
`qr_` receipt written to `auditDir`. It does not call `npx`, does not invoke
`cargo`, does not contact the network, and does not call a model.

## Tools

Without a `kar` block the server exposes `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status`. Adding a `kar` block also exposes
`knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`.

A receipt is an integrity check. It does not mean a claim is proven.

## Related

- [Rig integration](../../docs/integrations/rig.md)
- [`@knolo/mcp` README](../../packages/mcp/README.md) for server config details

---

## License

Apache-2.0
