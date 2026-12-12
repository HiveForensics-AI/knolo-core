# Strands Agents

Use the [Strands MCP client](https://strandsagents.com/docs/user-guide/sdk/tools/mcp-tools/)
to read a pinned Knowledge Image. Keep export decisions in the application
so the agent never needs access to the audit directory.

## Connect a local server

Install the [example requirements](../../examples/strands/requirements.txt).
Set `KNOLO_MCP_CONFIG` to the absolute path of your
[Knolo config](../../packages/mcp/README.md). Use a mount with a byte digest,
state root, policy, principal and writable local audit directory. The
[Strands settings](../../examples/strands/mcp.json) start `@knolo/mcp@0.2.4`
over stdio. The first `npx` run may download the package.

From the repository root, inspect the tools without starting a model.

```python
from strands.tools.mcp import MCPClient

(client,) = MCPClient.load_servers("examples/strands/mcp.json")
with client:
    print(sorted(tool.tool_name for tool in client.list_tools_sync()))
```

Strands exposes `policy_knolo_get` and `policy_knolo_search` to the agent.
The prefix keeps names distinct when two servers expose similar tools. Use
the original names `knolo_search` and `knolo_get` in `call_tool_sync`. The
filter limits tool discovery. Knolo enforces access through the mount policy.

## Hand off a receipt

The [offline walkthrough](../../examples/strands/README.md) uses a public
refund policy and synthetic caller data. To adapt it, keep the `imageId`,
`objectId`, `stateRoot` and `receiptId` from a single hit. If the root changes,
repeat the search. If the audit write fails, stop.

Export the query receipt locally with `knolo receipt export RECEIPT_ID
--config CONFIG_PATH --redact --out query.receipt.json`. Inspect the
[redacted bundle](../guides/receipt-bundle.md) and the **whole image**.
A recipient can read image bytes beyond the selected passage. If the query
contains a customer identifier, run a fresh search using public terms and
review that result. Editing the original question can break replay.

Share only an approved bundle and its exact image. The recipient needs
neither the config nor the audit record. Verification checks the pins,
authorization and replay. The [citation](../guides/verified-answer.md)
identifies the received bytes. Review the actual passage before relying
on a written answer.
