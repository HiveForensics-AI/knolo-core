# LibreChat

LibreChat starts this server from `mcpServers.knolo` in `librechat.yaml`.
The sample is [`librechat.yaml`](librechat.yaml). It runs
`npx -y @knolo/mcp@0.2.7` and sets `KNOLO_MCP_CONFIG` to
`/absolute/knolo-mcp.json`. Replace that path with the absolute path of
your config. A missing or relative path fails closed. The server does not
listen on a port.

Stdio servers in LibreChat start once and are shared by every user. The
caller and the session come from `agentId` in `knolo-mcp.json` at startup.
This example does not set a per-user identity.

The host owns the model. Confirm `knolo_search`, `knolo_get`,
`knolo_verify`, and `knolo_status` are listed. A question about mounted
knowledge should cite `imageId`, `objectId`, and a `qr_` receipt. A receipt
is an integrity check. The demo image for that check is the pinned image in
[`examples/glama`](../glama/README.md). This directory does not build a
second image.

`node examples/librechat/smoke.mjs` writes an absolute config for that
image and starts the workspace server the same way the sample does, with
`KNOLO_MCP_CONFIG` and no `--config` argument. It drives `initialize`,
`tools/list`, `knolo_status`, and `knolo_search`, checks that a `qr_`
receipt is written to the audit directory, checks that a missing config
fails closed, and exits. It does not call `npx` and it does not listen on
a port. The root `npm test` runs it too.

## Docker

LibreChat usually runs in Docker Compose. The API container needs `npx` on
its PATH. Mount the Knowledge Image and `knolo-mcp.json` into the container.
`KNOLO_MCP_CONFIG` and every path inside `knolo-mcp.json` must be those
in-container absolute paths. A host path or a relative path fails closed.
