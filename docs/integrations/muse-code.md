# Muse Code

[Muse Code](https://dev.meta.ai/docs/muse-code) is a terminal agent from
Meta. It starts Knolo as a child process over stdio. Knolo needs no API
key or listening port; the host owns any model.

## Two files, two jobs

1. Prepare an absolute path to a local `knolo-mcp.json` using the
   [mount guide](../guides/pack-share-mount.md). This is **Knolo's** file:
   the image, SHA-256, state root, policy, caller and writable audit
   directory belong here. Keep it and the audit data local.
2. Merge the `knolo` entry from [mcp.json](../../examples/muse-code/mcp.json)
   into **Muse's** `.mcp.json` at the root of a project you trust. Preserve
   other servers. Replace the placeholder with the absolute path from
   step 1. This is a project file, not the user settings format.

```json
{
  "mcpServers": {
    "knolo": {
      "command": "npx",
      "args": ["-y", "@knolo/mcp@0.2.7", "--config", "/absolute/knolo-mcp.json"]
    }
  }
}
```

This command requires Node 20+ and `npx` on the host's PATH. First use can
download the pinned package. To avoid a package fetch or a Windows command
shim, use the [local example](../../examples/muse-code/README.md) with
`--keep`. It emits absolute paths to Node and the built server. Keep each
path as a single JSON argument even if it contains spaces. On Windows,
use forward slashes or escaped backslashes.

## Check what the host actually sees

Review every launch command before trusting a project: stdio servers are
local processes. Restart Muse Code in the trusted project and open `/mcp`.
If `muse mcp list --project --json` is empty, check the project root, the
leading dot in `.mcp.json` and workspace trust before changing Knolo's
config. A project file need not load in an untrusted workspace.

For a plain mount, expect `knolo_status`, `knolo_verify`, `knolo_search`
and `knolo_get`. A KAR mount can expose more tools. The
[smoke test](../../examples/muse-code/README.md) checks a plain mount
and can require the tools in a real Muse Code session without a model.
See Meta's [MCP and toolset guide](https://dev.meta.ai/docs/muse-code/extending)
and [project configuration changes](https://dev.meta.ai/docs/muse-code/changelog).

With the demo fixture, try this in a model-backed session only if you want
the host to send demo data to its model:

> Check the mount and verify it. Search glama-demo for enterprise refunds.
> Read the matching object at its returned state root. Give the annual
> refund window, the receipt ID and the state root. If no object supports
> the answer, say so.

The demo text says 30 days. The receipt does not verify the model's answer.
To pass the query evidence to another reader, follow the
[portable receipt guide](../guides/receipt-bundle.md). If the image pin
does not match, fix the mount or obtain the intended image rather than
dropping the pin. Remove just the Knolo entry and restart Muse to disconnect.
