# Reopen a pinned passage in Nanocoder

A new Nanocoder session can look up a previous answer's source without
retaining the chat. Save the image ID, object ID and state root returned by
`knolo_search`. These three fields identify the passage for `knolo_get`.

## Connect a project

1. Prepare a [Knolo MCP configuration](../../packages/mcp/README.md) with
   absolute paths to a pinned image, its policy and a writable audit directory.
   Give the configured agent permission to query and read that image.
2. Merge the `mcpServers.knolo` entry in [mcp.json](./mcp.json) into the
   project's `.mcp.json`. Replace `/absolute/knolo-mcp.json` with the absolute
   path from step 1. Keep local paths and receipts out of source control.
   The launcher needs Node 20+ and `npx`. Its first run can download the
   pinned server package.
3. In Nanocoder, use `/mcp` to check the connection. If Knolo is connected
   but the model cannot see it, check the tool profile in `/tune`. MCP tools
   need the `full` profile. Plan mode also filters out tools without
   `readOnlyHint: true`. The example leaves tool approvals at their defaults.
   See the
   [Nanocoder MCP guide](https://github.com/Nano-Collective/nanocoder/blob/main/docs/configuration/mcp-configuration.md).

For example, search the Glama demo for `enterprise refunds` and keep the
three fields from the first hit. In the next session, run `knolo_verify`
for that image. If verification succeeds, pass the saved fields to
`knolo_get`. A changed state root calls for a new search. Do not substitute a
new root into the saved reference. Verification checks the image's integrity.
It cannot establish whether the refund policy is still in effect.

## Offline smoke test

From a checkout with workspace dependencies installed, run the following.

```sh
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node --test examples/nanocoder/smoke.mjs
```

The test checks the Nanocoder config and tool annotations, searches the
pinned [Glama demo](../glama/README.md), and checks the local query receipt.
A second server process verifies the image and reopens the same 30-day
refund passage. Temporary configuration and receipts are removed on exit.
The test uses the workspace server over stdio. It launches neither
Nanocoder nor a model and does not run `npx`.
