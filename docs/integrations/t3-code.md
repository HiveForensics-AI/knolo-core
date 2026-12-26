# T3 Code

Use a project server to give agents in one [T3 Code](https://github.com/pingdotgg/t3code)
project access to a pinned Knowledge Image. The command uses the local
`@knolo/mcp` build and absolute paths. Opening another worktree changes the
working directory but keeps the same image and audit directory.

## Connect a project

1. Run the [setup example](../../examples/t3-code/README.md) on the T3 Code
   environment that will launch the server. A remote environment needs
   paths on the remote machine.
2. In **Settings → Tools**, select the project and add a command server.
   Use the name `knolo-local` if it is free. Copy the `command` value and
   the three `args` values from the printed definition. Enter each argument
   separately, including `--config`. Use the decoded paths, without JSON
   quotes or doubled backslashes. No token, URL or shell is needed.
3. Start a new agent session. T3 Code can cache the tool list and start the
   process on demand. Leave **Start with every session** off for the demo.

For the host's scope and restart behavior, see
[T3 Code's MCP guide](https://github.com/pingdotgg/t3code/blob/main/docs/user/tools.md).
The setup helper rejects literal `${` in launch paths because the host
expands environment references before it starts a server.

## Take a result into another session

With the demo connected, try this request in the first session.

> Call knolo_status and knolo_verify. If glama-demo is ready and valid,
> use knolo_search for “enterprise refunds”. Show me the hit's imageId,
> objectId and stateRoot and the search receipt ID.

Keep those three hit fields together. In a new session, pass them to
`knolo_get` unchanged. The full [demo policy](../../examples/glama/docs/refunds.md)
gives 30 days for annual enterprise plans and 14 days for monthly plans.
The receipt records the lookup. It cannot establish that the policy is true.

If the pin fails, compare the selected image with the trusted
[pins](../../examples/glama/pins.json) before trying again. After changing
the command or config, use **Restart agent session**. A cached tool name
alone does not show that the image loaded.

The audit directory can contain search terms. Use a separate private
directory for each project. To disconnect, remove the project server in
**Settings → Tools**. Keep any receipts you need before deleting the demo
directory. Your original image and policy stay in the checkout.
