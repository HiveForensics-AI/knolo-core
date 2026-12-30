# Sim Studio + Knolo (Streamable HTTP Bridge)

A zero-dependency Node.js adapter connecting **Sim Studio** (`simstudioai/sim`) to a local, pinned **`@knolo/mcp`** Knowledge Image.

**Why a bridge?** `@knolo/mcp` speaks `stdio` only (no runtime network listener), while Sim Studio registers external MCP tools over **Streamable HTTP** (`url` + optional `headers`) and does not accept local `stdio` commands. `bridge.mjs` runs strictly on loopback (`127.0.0.1`) by default, spawns your pinned `@knolo/mcp` subprocess locally, enforces optional Bearer-token auth (`crypto.timingSafeEqual`), validates payload size and JSON-RPC 2.0 shape, and preserves full read-only receipt auditing.

## Files

- `bridge.mjs` — zero-dependency loopback Streamable HTTP → `@knolo/mcp` stdio bridge (`POST /mcp`, `DELETE /mcp`, `GET /healthz`).
- `sim-mcp.example.json` — ready-to-paste Sim Studio **Edit JSON** snippet (`mcpServers.knolo.url` + `headers.Authorization` secret reference).
- `knolo-mcp.example.json` — sample `@knolo/mcp` mount config pinning a local V5 Knowledge Image.
- `smoke-test.mjs` — offline end-to-end test validating schema, fail-closed security controls, and real HTTP → stdio MCP tool calls against `examples/glama/demo.v5`.

## Quick start

1. Copy `knolo-mcp.example.json` to a local path and fill in your pinned `skills.v5` path, `sha256`, `stateRoot`, `policyPath`, and `auditDir` (`agentId: "sim-studio"`).
2. Export a bridge token and start the bridge:

```bash
export KNOLO_BRIDGE_TOKEN="$(openssl rand -hex 32)"
node examples/sim-studio-knolo/bridge.mjs \
  --config /absolute/path/to/knolo-mcp.json \
  --port 8765
```

3. In Sim Studio, open **Settings → MCP tools** (or **Add MCP server** on an Agent node), choose **Edit JSON**, and paste `sim-mcp.example.json` (replacing `{{KNOLO_BRIDGE_TOKEN}}` with your Sim secret reference).

> **Self-hosted networking note:** If Sim runs inside Docker and the bridge runs on the host, prefer placing a TLS/reverse proxy with the Bearer token in front of the bridge rather than exposing an unauthenticated listener. `bridge.mjs` refuses non-loopback `--host` values unless both `--allow-non-loopback` and a Bearer token are explicitly supplied.

## Security defaults

- Loopback-only bind (`127.0.0.1`) by default; non-loopback without `--allow-non-loopback` + Bearer token exits non-zero.
- Constant-time Bearer token comparison (`crypto.timingSafeEqual`).
- Missing config file fails closed before opening any listening socket.
- Enforces `Content-Type: application/json` (`415`), body size limit (`413`, default `1 MiB`), valid JSON-RPC 2.0 object (`400`), and `POST`/`DELETE` only (`405`).
- `/healthz` reports liveness only — no config paths, mount details, or tokens.
- Read-only Knolo queries; every `knolo_search` still writes a pinned `openclaw-knolo-query-v1` receipt to `auditDir`.

## Verify locally (offline, zero network)

From repository root after building `@knolo/core`, `@knolo/exchange`, `@knolo/tools`, and `@knolo/mcp`:

```bash
node examples/sim-studio-knolo/smoke-test.mjs
```

The smoke test exercises the real `bridge.mjs` subprocess and workspace `@knolo/mcp` binary against the committed `examples/glama/demo.v5` pin, verifies 8 negative/fail-closed controls, executes `initialize`, `notifications/initialized`, `tools/list`, `knolo_status`, and `knolo_search` over HTTP, asserts a matching `qr_*` receipt file was written to `auditDir`, and cleanly shuts down.

## License

Licensed under **Apache-2.0** (`LICENSE`). See `NOTICE.md` for attribution notes.
