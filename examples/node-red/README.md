# Route Knolo lookups in Node-RED

A support ticket for `enterprise customs` can return the same refund excerpt
as `enterprise refunds`. A test for a nonempty list would pass both tickets
along. This example reads the search mode from the receipt for one pinned
image. Only a hit matching all retained search terms goes to the first wire.

## Run the offline smoke

From the repository root on Node.js 22 or 24, install the workspace and
the example's own test dependencies. No model, API key or running editor
is needed.

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/core --workspace @knolo/tools
npm install --prefix examples/node-red --no-package-lock --ignore-scripts
npm run smoke --prefix examples/node-red
```

The [test](smoke.cjs) builds the existing [support fixture](../google_adk_python/prepare-fixture.mjs)
in a temporary directory. It runs the [flow](flow.json) in the Node-RED test
runtime with the real Catch node, sends five tickets together, checks the
routes and replays all four search receipts with `verifyReceipt`.

| Input in `msg.payload` | Output    | Result                                              |
| ---------------------- | --------- | --------------------------------------------------- |
| `enterprise refunds`   | All terms | `all`, includes the 30-day excerpt                  |
| `enterprise customs`   | Review    | `partial`                                           |
| `annual OR monthly`    | Review    | `any`                                               |
| `train tickets`        | Review    | `none`                                              |
| Empty string           | Catch     | Invalid query, no previous evidence carried forward |

## Try the flow in a local editor

After the build above, run these commands from the repository root in a POSIX shell.
Keep the demo separate from your normal Node-RED user directory.

```sh
export KNOLO_MCP_CONFIG="$(node examples/google_adk_python/prepare-fixture.mjs)"
node examples/node-red/node_modules/node-red/red.js --userDir "$(mktemp -d)" \
  -D uiHost=127.0.0.1 -D "nodesDir=$PWD/examples/node-red/nodes"
```

Open the local editor address printed at startup. Import [flow.json](flow.json),
deploy and click each Inject button. Inspect the Debug sidebar. The original
query and ticket metadata stay on the message. The node owns `msg.knolo`.
Both normal outputs include `receipts`. On Review, `hits` is empty so that a
downstream step cannot mistake a partial excerpt for an answer. A full match
is still only a retrieval signal. A receipt checks replay. The answer still needs review.

The node uses the host configuration's `agentId` and the image ID selected in
the editor. Incoming messages supply only query text. It loads the pinned
image on the first message and shares that service until redeployment.
After changing the configuration or fixing a startup error, redeploy the node.
The [local audit directory](../../packages/knolo-tools/README.md) contains
queries. Use synthetic data for the demo and keep the directory private.
