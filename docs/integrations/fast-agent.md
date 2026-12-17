# fast-agent

A support agent has one image with two refund windows. To reopen the exact
passage it used, keep the search hit's `imageId`, `objectId` **and**
`stateRoot` together. To let someone else replay the search, also keep
its `receiptId`. The [runnable example](../../examples/fast-agent/README.md)
exercises both steps with fast-agent's MCP client and a local Knolo server.

## Connect a mount

Build the server as in the example. Merge the `knolo` entry from
[fast-agent.yaml](../../examples/fast-agent/fast-agent.yaml) into the
`mcp.servers` section of your [fast-agent configuration](https://fast-agent.ai/mcp/client-servers/).
Set the two variables in the shell that starts the host. For the two-chunk
fixture on macOS or Linux, run these from the repository root.

```sh
export KNOLO_MCP_SERVER="$PWD/packages/mcp/bin/knolo-mcp.mjs"
export KNOLO_MCP_CONFIG="$(node examples/google_adk_python/prepare-fixture.mjs)"
```

Use these commands from the same directory in PowerShell.

```powershell
$env:KNOLO_MCP_SERVER = (Resolve-Path packages/mcp/bin/knolo-mcp.mjs).Path
$env:KNOLO_MCP_CONFIG = node examples/google_adk_python/prepare-fixture.mjs
```

For a real image, replace the second value with the absolute path of
your [mount config](../../packages/mcp/README.md). Keep the pin, principal,
policy and writable audit directory there. The YAML passes the server
script, `--config` and its value as three separate arguments to `node`.

Include `servers=["knolo"]` on the [fast-agent decorator](https://fast-agent.ai/agents/defining/python_api/)
that needs these tools. The host chooses the model and what context to
send to it. The smoke uses `fast-agent-mcp==0.10.86` directly without a
model. Its client imports are specific to that version.

## Keep the search and the read together

| Step | Check |
| --- | --- |
| `knolo_status` and `knolo_verify` | Check that the mount is ready and its digest and state root match the expected pin. |
| `knolo_search` | Look up `enterprise refunds`. Match the hit to its receipt by image, state root, plan root, result root and receipt ID. |
| `knolo_get` | Pass the three identifiers from that hit. On `STATE_ROOT_MISMATCH`, check the mount and start a new search. |

The fixture should return the annual plan's 30-day passage. A search
receipt covers the query result. A later read still needs its own root
check. The smoke deliberately changes only the root on the second read
to show why.

Use [receipt export and verification](../guides/receipt-bundle.md) while
you still have the audit directory. Supply the same image with `--pack`
for replay. A [citation](../guides/verified-answer.md) identifies the
bundle and pack by digest. Verification establishes what the search
returned under that pin. The policy text itself can still be wrong.
