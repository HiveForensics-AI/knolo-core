# AnythingLLM

AnythingLLM starts this server from `plugins/anythingllm_mcp_servers.json`
in its storage directory. The sample is
[`anythingllm_mcp_servers.json`](anythingllm_mcp_servers.json). It runs
`npx -y @knolo/mcp@0.2.7 --config /absolute/knolo-mcp.json`. Replace
`/absolute/knolo-mcp.json` with the absolute path of your config. A missing
or relative path fails closed. The server does not listen on a port.

Desktop storage, then `plugins/anythingllm_mcp_servers.json`:

- macOS: `~/Library/Application Support/anythingllm-desktop/storage`
- Linux: `~/.config/anythingllm-desktop/storage`
- Windows: `%APPDATA%\anythingllm-desktop\storage`

The host owns the model. Open Agent Skills and confirm `knolo_search`,
`knolo_get`, `knolo_verify`, and `knolo_status` are listed. A question about
mounted knowledge should cite `imageId`, `objectId`, and a `qr_` receipt.
A receipt is an integrity check. The demo image for that check is the pinned
image in [`examples/glama`](../glama/README.md). This directory does not
build a second image.

`node examples/anythingllm/smoke.mjs` writes an absolute config for that
image and starts the workspace server with the same `--config` shape. It
drives `initialize`, `tools/list`, `knolo_status`, and `knolo_search`,
checks that a `qr_` receipt is written to the audit directory, checks that
a missing config fails closed, and exits. It does not call `npx` and it
does not listen on a port. The root `npm test` runs it too.

## Docker

AnythingLLM Docker reads the same file under the `STORAGE_LOCATION`
directory you set when you start the container. The image already includes
`npx`. Mount the Knowledge Image and `knolo-mcp.json` into the container.
AnythingLLM reaches that storage at `/app/server/storage`. The `--config`
argument and every path inside `knolo-mcp.json` must be those in-container
absolute paths. A host path or a relative path fails closed.
