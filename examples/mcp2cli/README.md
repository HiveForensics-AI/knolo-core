# Resume a Knolo search with mcp2cli

**How long can a monthly customer request a refund?** The pinned [refund
note](../glama/docs/refunds.md) covers two plans. A search for `monthly plans`
matches both terms in the object. With a 66-byte limit, the returned excerpt
ends at the **annual** rule, 30 days. Quoting that number would give the wrong
answer. Reading the rest of the same object gives **14 days**.

[mcp2cli](https://github.com/knowsuchagency/mcp2cli) turns MCP tools into
shell commands. This example carries the image ID, object ID, state root and
byte offset from a search in one process to a read in another. It runs in
both directions between the CLI's `legacy` and `2026-07-28` modes.

## Run the smoke test

Use Node.js 20+ and [mcp2cli 4.4.3](https://pypi.org/project/mcp2cli/4.4.3/)
on PATH. From the repository root, in an activated Python virtual environment,
run the following commands.

```sh
python -m pip install mcp2cli==4.4.3
npm ci --ignore-scripts --no-audit --no-fund
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/mcp2cli/smoke.mjs
```

Installation can require network access. The smoke runs offline with the
workspace server and [Glama image and pins](../glama/README.md). No model,
API key or daemon is needed. It creates and removes a temporary mount file,
audit directory and CLI cache. It leaves the fixture unchanged.

Expect `ok: true`. Each direction reports `cursor: 66`, `bytes: 111`,
`monthlyDays: 14` and `wrongRootRejected: true`. Receipt IDs can vary.
The smoke checks the JSON text against structured content, matches each
search to its local audit record and compares the reconstructed bytes to
the entire note. A read with a different state root must exit 1 with
`STATE_ROOT_MISMATCH`. A generic startup failure fails the test.

## Use the generated commands on another mount

With your own absolute [Knolo MCP config](../../packages/mcp/README.md) path
in `KNOLO_MCP_CONFIG`, run from the built repository root in a POSIX shell.
Replace `glama-demo` with your mount ID.

```sh
knolo() {
  mcp2cli --mcp-stdio "node packages/mcp/bin/knolo-mcp.mjs" \
    --env "KNOLO_MCP_CONFIG=$KNOLO_MCP_CONFIG" --json --refresh "$@"
}
knolo --list --compact
knolo --protocol legacy knolo-search --image-ids '["glama-demo"]' \
  --query 'monthly plans' --limit 1
```

Read `structuredContent.hits[0]` only after checking the exit code, `isError`
and that a hit exists. Assign its `imageId`, `objectId`, `stateRoot` and
`end` fields to the variables below. The search takes a JSON array of image
IDs. The read takes one ID and a byte offset.

```sh
knolo --protocol 2026-07-28 knolo-get --image-id "$imageId" \
  --object-id "$objectId" --state-root "$stateRoot" --start "$end"
```

The example knows the fixture length. For another document, check each
page for the required passage and a strictly advancing byte offset. Stop
if the state root changes and run a new search. A query receipt identifies
the retrieval. It cannot determine which plan applies to a customer.
