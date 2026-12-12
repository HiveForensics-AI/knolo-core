# MCPorter

[MCPorter](https://github.com/openclaw/mcporter) can call a local Knolo
server from a Node process. The [example](../../examples/mcporter/README.md)
uses one runtime for the whole search. No daemon or model is needed.

## Connect a mount

1. Follow the [example setup](../../examples/mcporter/README.md) from the
   repository root with Node 24 or newer and MCPorter 0.18.0.
2. Set `KNOLO_MCP_CONFIG` to an absolute path to your
   [Knolo MCP config](../../packages/mcp/README.md). This file names the
   local image, pins, policy and writable audit directory.
3. Pass a mount ID from that file and a query to
   [search.mjs](../../examples/mcporter/search.mjs).

```sh
export KNOLO_MCP_CONFIG=/absolute/path/to/knolo-mcp.json
node examples/mcporter/search.mjs support-policy "enterprise refunds"
```

The separate [mcporter.json](../../examples/mcporter/mcporter.json) tells
MCPorter how to start the workspace server. The runtime loads it by absolute
path. Its `cwd` resolves relative to the configuration file, so Node starts
in the repository root. The environment entry forwards the Knolo config
path. An empty `imports` list disables discovery of other editor servers.
See [MCPorter configuration](https://github.com/openclaw/mcporter/blob/main/docs/config.md).

## Read the result

The client checks `knolo_status`, searches only the selected image with
`knolo_search`, then compares the receipt's state root with `knolo_verify`.
It passes the hit's object ID, state root and byte range to `knolo_get`.
If the text differs from the excerpt, the command stops. A successful
search prints JSON with `receipt` and `evidence`. A search with no hits
still has a receipt and prints `evidence: null`.

The [smoke test](../../examples/mcporter/smoke.mjs) closes the client before
exporting a caller-redacted [receipt bundle](../guides/receipt-bundle.md).
It uses `citeReceiptBundle` from `@knolo/tools` to replay the search and
checks that the returned object and byte range match the evidence. The
query text remains in the bundle. A receipt checks retrieval integrity.
It does not establish whether the source's claim is true.
