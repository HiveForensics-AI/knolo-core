# SparkACEHarness with Knolo over stdio

Give [SparkACEHarness](https://github.com/XHToken/spark-ace-harness) a
read-only, pinned Knowledge Image. The host launches [`@knolo/mcp`](../../packages/mcp/README.md)
as a local child process. This example reuses the [Glama fixture](../glama/README.md)
and its policy. The smoke test needs no model, tokens or online account.

## Prepare a local mount

Run these commands at the Knolo repository root with Node.js 24.11 or later.
Skip the install and build if both workspaces are already built.

```sh
npm ci --workspace @knolo/mcp --ignore-scripts
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/spark-ace-harness-mcp/prepare.mjs ../spark-knolo-demo
```

Choose a **new** directory under an existing parent. The last command writes
two files there with absolute paths and creates an empty `audit/` directory.
It leaves your SparkACEHarness settings alone.

- `knolo-mcp.json` points to `demo.v5`, pins both `sha256` and `stateRoot`,
  and grants `spark-ace-harness` the fixture's `mcp:reader` principal.
- `mcp.json` is a SparkACEHarness entry. The [template](mcp.json) shows the
  launch arguments. The generator substitutes the current Node executable,
  the built server's launcher and the new config file as separate arguments.

For an existing Knolo mount, point the last argument of the template at
your own pinned MCP config. Keep its `auditDir` writable. With the generated
example, keep the checkout and the new directory in place while using it.
Search receipts include the query text.

## Connect an existing host

In **Extensions → MCP servers**, add `knolo` using the generated entry.
Alternatively, merge only `mcpServers.knolo` into `~/.sparkaceharness/mcp/mcp.json`
(or `$SPARKACEHARNESS_HOME/mcp/mcp.json`). Keep any other entries.
[SparkACEHarness configuration](https://github.com/XHToken/spark-ace-harness/blob/45b8d5fa06f744e035667becd115bef1b1b212e1/docs/CONFIGURATION.md#mcp-servers)
describes `exposure`. Setting it to `direct` gives the model four named tools.

Try this with tool confirmations enabled in a new conversation.

> Check the status and pins of glama-demo. Search that image for "refunds".
> Read the returned object at the same state root and byte range. Quote both
> refund periods and include the search receipt ID. If there is no match, stop.

The host displays `knolo_status`, `knolo_verify`, `knolo_search` and
`knolo_get` under the server. The model sees names such as
`mcp__knolo__knolo_search`. Pass `imageIds: ["glama-demo"]` to search.
For get, copy `imageId`, `objectId`, `stateRoot`, `start` and `end` from
one hit. The fixture says **30 days** for annual enterprise refunds and
**14 days** for monthly plans. Match the hit's `receiptId` to
`audit/<receiptId>.json`. A receipt records what the server returned.
It makes no claim about the accuracy of the source.

## Run the smoke test

The configuration test runs directly from this checkout. The three host
tests require the built Knolo packages above and a separate SparkACEHarness
checkout. They use its internal `McpServers` and `AgentKernel` APIs, so use
this revision with its lockfile and patched kernel (pnpm 11.5.2).

```sh
git clone https://github.com/XHToken/spark-ace-harness.git ../spark-ace-harness
git -C ../spark-ace-harness checkout 45b8d5fa06f744e035667becd115bef1b1b212e1
pnpm --dir ../spark-ace-harness --filter @sparkaceharness/core install --frozen-lockfile --ignore-scripts
```

After dependency setup, run offline from the Knolo root.

```sh
KNOLO_SPARK_ROOT=../spark-ace-harness node --test examples/spark-ace-harness-mcp/smoke.test.mjs
```

In PowerShell, set `$env:KNOLO_SPARK_ROOT = '../spark-ace-harness'` before
running `node --test examples/spark-ace-harness-mcp/smoke.test.mjs`.
Expect **four passes**. With the variable unset, the three host tests skip.

Each host test uses a fresh temporary home and workspace. A short-lived
loopback HTTP fixture supplies scripted chat completions to the real kernel.
All Knolo calls use the host's native MCP stdio transport. The test checks
discovery, disabling and re-enabling the server, and confirmation of exact
tool arguments. A stale state root exposes no tools. With matching pins,
the test denies the first search and checks that no receipt was
written. An approved search produces a receipt, even on a miss. On a hit,
the test compares the returned passage and range to the receipt. After the
host exits and the temporary data is gone, the parent replays both the hit
and miss receipts against the pinned image and policy with
`verifyKnoloReceiptBundleV1`. Model behavior and the web UI are outside the
test.

## License

Apache-2.0
