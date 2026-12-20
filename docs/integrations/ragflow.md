# RAGFlow

[RAGFlow](https://ragflow.io) registers external MCP servers in **User settings -> MCP** using `streamable-http` or `sse`. The example is [`examples/ragflow`](../../examples/ragflow/README.md). Knolo's server speaks stdio. Knolo does not call a model and does not read an API key. A RAGFlow agent workflow belongs to the host.

```bash
npx -y @knolo/mcp@0.2.5 --config /absolute/knolo-mcp.json
```

`@knolo/mcp@0.2.5` is the npm release. The server does not listen on a port. Replace `/absolute/knolo-mcp.json` with the absolute path to your Knolo MCP config pointing at a pinned local Knowledge Image. A missing or relative path fails closed. `npx` and Node 20+ must be on the `PATH` used to launch the command.

## Transport boundary

RAGFlow's MCP client connects to `streamable-http` or `sse` endpoints (`server_type`, `url`, and optional `Authorization` bearer header) and does not spawn local `stdio` processes directly.

- [`examples/ragflow/mcp.json`](../../examples/ragflow/mcp.json) stores the pinned stdio launch command.
- [`examples/ragflow/ragflow-mcp-server.json`](../../examples/ragflow/ragflow-mcp-server.json) shows the RAGFlow `streamable-http` registration fields for users running a separate local loopback stdio-to-Streamable-HTTP bridge. Keep any bridge bound to `127.0.0.1` with bearer auth, or on an internal container network without publishing the port publicly.

This repository does not ship a proxy, open a listening socket, or bundle a container.

## Tools and receipts

A mount without a `kar` block exposes `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status`. A mount with a `kar` block also exposes `knolo_kar_evaluate`, `knolo_kar_verify`, and `knolo_cortex_verify`. Pins, policy, and the audit directory stay in the config file. Tool arguments cannot set the caller, the image, or the policy.

`knolo_search` writes an `openclaw-knolo-query-v1` receipt before it returns hits. Each hit carries an object id and the image state root.

A receipt is an integrity check. It does not mean a claim is proven. Verification checks the image bytes, the state root, and the policy root. `SATISFIED` from `knolo_kar_evaluate` means evidence requirements were met. A policy denial returns `ACCESS_DENIED`. An unwritable audit directory returns `AUDIT_UNAVAILABLE` and no hits.

The server does not download images, write knowledge, or call a model.

## Offline smoke

From a `knolo-core` checkout:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/ragflow/smoke.mjs
```

The smoke validates both example config files, confirms a missing config fails closed, drives `@knolo/mcp` over stdio (`initialize`, `tools/list`, `knolo_status`, `knolo_verify`, `knolo_search`, `knolo_get`), and runs `knolo receipt export --redact`, `knolo receipt verify`, `knolo receipt cite`, plus a 1-byte image tamper rejection check.

Server configuration is documented in the [`@knolo/mcp` README](../../packages/mcp/README.md).
