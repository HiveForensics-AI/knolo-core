# Check a Knolo mount with MCP Inspector

Use the [Inspector CLI](https://github.com/modelcontextprotocol/inspector/blob/main/clients/cli/README.md) to test a local Knolo server before connecting an agent. The CLI can list all four tools even when a search misses the document you need. This example checks the text a reader actually receives and replays the search receipt after the server exits.

## Try the demo

Use Node 24.24.0 and npm from the repository root. In a fresh checkout, build the workspaces and install Inspector under this example only.

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
npm install --prefix examples/mcp-inspector --ignore-scripts --no-save --no-package-lock @modelcontextprotocol/inspector@2.20.0
node examples/mcp-inspector/smoke.mjs
```

After installation the last command works offline. It uses stdio, a temporary audit directory and the [Glama fixture](../glama/). Each Inspector command starts a fresh server. The test removes its temporary files on exit.

```text
Inspector read both deadlines across restarts and replayed the original search.
```

1. List the tools, check the mount with `knolo_status` and compare the verified image with the [published pins](../glama/pins.json).
2. Search for `annual refunds`. With an 80-byte excerpt, the reader sees the annual deadline of 30 days. The text cuts off just after “Monthly plans”.
3. Pass the hit's image ID, object ID, state root and `end` byte offset to `knolo_get`. The continuation gives the monthly deadline of 14 days. Compare the joined text with the [source](../glama/docs/refunds.md).
4. Search for `overnight`. This returns zero hits and a second receipt. Export the **first** receipt by ID with caller redaction and verify it against the local image using `knolo receipt verify`.

The receipt replays the search. The separate text comparison checks the continuation.

## Check your own server

Start with a [Knolo server config](../../packages/mcp/README.md#config) you trust. Keep the server config and Inspector file separate. The first command creates a new Inspector file and refuses to overwrite an existing one.

```sh
node examples/mcp-inspector/config.mjs "/path/to/knolo-mcp.json" inspector.json
npm exec --prefix examples/mcp-inspector --offline -- mcp-inspector --cli --config inspector.json --server knolo --method tools/call --tool-name knolo_status --format json
```

Look for your image ID and expected state root in `result.structuredContent.mounts`. Check `result.isError` before using a tool response. The generated file points at this checkout, the current Node executable and your server config by absolute path. Keep it local and regenerate it if any of those paths move.
