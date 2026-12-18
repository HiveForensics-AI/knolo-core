# Kiro

Use Knolo to distinguish a documented requirement from a proposal in a Kiro
spec. The [workspace example](../../examples/kiro/README.md) includes an
opt-in steering file and a local stdio server definition.

## Set up a workspace

1. Start with an absolute path to a [Knolo MCP config](../../packages/mcp/README.md)
   for a pinned V5 image, policy and writable audit directory. For a disposable
   demo, build the workspaces as in the example and run
   `node examples/google_adk_python/prepare-fixture.mjs` from the repo root.
   It prints the config path. Keep its temporary directory until you disconnect.
2. Merge the `knolo` entry from [mcp.json](../../examples/kiro/mcp.json)
   into `mcpServers` in `.kiro/settings/mcp.json`. Replace the final argument
   with that config path. In Windows JSON use forward slashes or escape
   backslashes. Keep the path as one argument even if it contains spaces.
3. Copy [knolo.md](../../examples/kiro/knolo.md) to `.kiro/steering/knolo.md`.
   In Kiro IDE, check that the server connects. The sample leaves `autoApprove`
   empty so you can review calls. The first `npx` launch can fetch
   `@knolo/mcp@0.2.4`. For offline use, replace `npx` and its first two
   arguments with `node` and the absolute path to the built checkout's
   `packages/mcp/bin/knolo-mcp.mjs`. Keep `--config` and its value.

## Check a criterion

Try this prompt with the demo connected.

> #knolo Check the annual enterprise refund window in support-policy.
> Does the same rule support 45 days? Draft one acceptance criterion.

Expect 30 days and a reference to the hit and receipt. A 45-day window
would need separate approval. The steering file asks Kiro to fetch the
object at the search root. If the root changes, repeat the search before
using the new evidence. An audit failure means no usable result.

The receipt checks retrieval integrity. It cannot prove the proposed text.
Keep private questions local. Even a [redacted bundle](../guides/receipt-bundle.md)
retains the query. Kiro controls which content reaches its model.

See Kiro's [MCP configuration](https://kiro.dev/docs/mcp/configuration/) and
[steering modes](https://kiro.dev/docs/steering/).
