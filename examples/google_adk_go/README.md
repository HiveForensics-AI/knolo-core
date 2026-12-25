# google_adk_go

One [Google ADK for Go](https://github.com/google/adk-go) agent reads a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.6`. The server is stdio only. ADK owns the model. This example does not call one.

The agent is created only when `KNOLO_MCP_CONFIG` is set. The toolset is `mcptoolset` over a stdio transport that launches `npx -y @knolo/mcp@0.2.6 --config <abs path>`. A search returns hits and an `openclaw-knolo-query-v1` receipt id.

Verification checks the image pin and policy. It does not decide that a claim is true. `SATISFIED`, on the KAR tools, means evidence requirements were met.

The directory name uses an underscore. ADK uses that name as the agent name, and a hyphen is rejected. The siblings are [`examples/google_adk_js`](../google_adk_js/README.md) and [`examples/google_adk_python`](../google_adk_python/README.md). The shared image, pins, and policy are in [`examples/glama`](../glama), and the mounting model is in [`docs/guides/pack-share-mount.md`](../../docs/guides/pack-share-mount.md).

## `goCompiled: false`

The offline smoke in this directory is Node.js. It drives `packages/mcp/bin/knolo-mcp.mjs` over stdio and asserts the config pin, the four tools, `knolo_status`, `knolo_search`, `knolo_get`, `knolo_verify`, and a `qr_` receipt on disk. It does not run `go build`. No Go module is downloaded, and `main.go` has not been compiled in this repository. Treat the Go wiring as a reviewed sketch until you build it:

```bash
cd examples/google_adk_go
go mod init example.com/knolo-adk-go
go get google.golang.org/adk@latest
go build ./...
```

The smoke reports `"goCompiled": false` in its JSON summary for that reason.

## Run the offline smoke

From the repository root, with `@knolo/core` and `@knolo/mcp` already built. Node.js 22 or newer, no network:

```bash
node examples/google_adk_go/smoke.mjs
```

The smoke reads `mcp.json`, checks that `mcpServers.knolo` pins `@knolo/mcp@0.2.6` with an absolute `--config` path, and confirms the server exits non-zero when the config is missing. It then writes a temporary `knolo-mcp.json` mounting `examples/glama/demo.v5` with the pinned `sha256` and `stateRoot`, and speaks JSON-RPC to the server. It searches with `imageIds: ["glama-demo"]` and expects a `qr_` receipt.

Point the same config at a model when you run the agent:

```bash
export KNOLO_MCP_CONFIG=/absolute/path/to/knolo-mcp.json
export GOOGLE_GENAI_API_KEY=...        # the host's key; this repo does not read it
go run .
```

The integration page is [docs/integrations/google-adk.md](../../docs/integrations/google-adk.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
