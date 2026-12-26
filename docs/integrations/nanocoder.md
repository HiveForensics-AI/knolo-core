# Nanocoder

A question in a new session may refer to a source you found yesterday.
Keep the image ID, object ID and state root together so you can reopen that
passage and detect a changed source.

## Connect a project

Use Node 22 or newer for Nanocoder. The example starts `@knolo/mcp@0.2.6`
over stdio. There is no port to configure. The first launch with `npx` may
download the package.

1. Prepare a [Knolo server config](../../packages/mcp/README.md#config).
   Use absolute paths for the image, policy and writable audit directory.
   Include the agent ID in the mount's `agents` list and give its principal
   permission to query and read the image.
2. Copy the `knolo` entry from [mcp.json](../../examples/nanocoder/mcp.json)
   into the `mcpServers` object in your project's `.mcp.json`. Preserve any
   other servers. Keep the server config and audit records outside the project.
3. Set `KNOLO_MCP_CONFIG` in the shell that starts Nanocoder. Nanocoder
   expands the variable in the command arguments. The server will not start
   if the path is missing or relative.

```sh
export KNOLO_MCP_CONFIG="$HOME/.config/knolo/knolo-mcp.json"
nanocoder
```

Open `/mcp` and check that Knolo is connected. If the model cannot see its
tools, check the tool profile in `/tune`. MCP tools require the `full`
profile. Plan mode also requires the server to advertise `readOnlyHint: true`.
The example leaves tool approval settings unchanged. See the
[Nanocoder MCP guide](https://github.com/Nano-Collective/nanocoder/blob/main/docs/configuration/mcp-configuration.md).

## Reopen a source

In the first session, use `knolo_status` to find a ready image. Call
`knolo_search` with a query and that image's ID in `imageIds`. Keep
`imageId`, `objectId` and `stateRoot` from the same hit.

In the next session, call `knolo_verify` with the saved `imageId`. Check
that verification succeeded and the root matches. Pass the three saved
fields to `knolo_get`. If the root differs or you get `STATE_ROOT_MISMATCH`,
search again. Replacing the old root in a bookmark could point you at
different evidence. Verification checks integrity, not whether a policy is
still in effect.

The [offline example](../../examples/nanocoder/README.md) demonstrates the
round trip with a sample refund policy, including the stale bookmark case.
