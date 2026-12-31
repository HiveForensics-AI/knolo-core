# AionUi local Knolo discovery

Refs #294 · Lane 2 · Apache-2.0

Generate a JSON entry with absolute Node, server and config paths. From
the repository root, build the packages and use an existing trusted
[shared mount](../../docs/guides/pack-share-mount.md):

```sh
npm ci
npm run build -w @knolo/core
npm run build -w @knolo/box
npm run build -w @knolo/mcp
node examples/aionui/config.mjs /absolute/path/to/knolo-mcp-shared.json
```

In AionUi's MCP management settings, import the printed JSON and test
the connection. Keep the image and policy at the configured paths.
Import only trusted commands. The generated JSON names local paths and
should stay on that machine.

## Reproduce the headless test

On Linux x86-64 with Node 24, Bash, curl, sha256sum and tar, after the builds:

```sh
bash examples/aionui/smoke.sh
```

Setup downloads the pinned [AionUi parser](https://github.com/iOfficeAI/AionUi/blob/e108b6b56b1a6eb99a00904878d0582f657b2908/packages/desktop/src/renderer/pages/settings/ToolsSettings/mcpJsonImport.ts)
and [AionCore v0.2.2](https://github.com/iOfficeAI/AionCore/releases/tag/v0.2.2).
The script checks the archive before extraction and checks both files
before executing them. No third-party source or binaries are bundled.
For an already downloaded pair, run
`node examples/aionui/smoke.mjs /path/to/parser.ts /path/to/aioncore`.

Use an isolated test machine. The test runs AionCore in local mode with
authentication disabled on a random IPv4 loopback port and a temporary
database and home. It uses the installed Node executable by absolute
path, so the optional bundled managed runtime is unnecessary. No API
keys, external agents or model requests are needed.

The real parser rejects an empty command. The smoke imports the generated
configuration through POST /api/mcp/servers/import, reloads it with
GET /api/mcp/servers, and calls POST /api/mcp/test-connection.
The original entry discovers exactly knolo_get, knolo_search, knolo_status
and knolo_verify. Subsequent probes add a Node PID recorder to check
child shutdown across a valid, bad and valid sequence. A wrong SHA-256
produces HTTP 502 MCP_PROTOCOL_ERROR during initialization. A separate
startup confirms IMAGE_INVALID on stderr. The saved tool list must
still contain the four expected names.

Passed with workspace and published @knolo/mcp 0.2.7. AionCore's
[connection handshake](https://github.com/iOfficeAI/AionCore/blob/v0.2.2/crates/aionui-mcp/src/connection_test/protocol.rs)
ends at tools/list. This test covers discovery and persistence only.
It does not exercise tools/call, search receipts, citation checks,
the graphical UI or agent inference.
