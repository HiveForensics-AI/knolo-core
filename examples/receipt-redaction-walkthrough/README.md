# Search-to-share receipt walkthrough with redaction

This example walks through running a local `knolo_search`, exporting the
resulting `openclaw-knolo-query-v1` receipt as a portable bundle with
`--redact`, verifying the redacted bundle offline against the pinned Knowledge
Image ([`../glama/demo.v5`](../glama/demo.v5)), and confirming that trying to
hide the query fails closed.

A receipt is an integrity check. It does not mean a claim is proven.

> **Privacy warning:** `--redact` omits the `caller` object (`agentId`,
> `runId`, `sessionId`), **not** the query text or query plan terms. Replay
> verification needs the query. **If the question is private, do not share the
> receipt.**

## Pinned packages

- `@knolo/mcp@0.2.7`
- `@knolo/cli@6.2.14`
- `@knolo/core@6.2.8`

## What `walkthrough.mjs` demonstrates

1. Runs a local `knolo_search` against `examples/glama/demo.v5` with caller
   metadata (`agentId`, `runId`, `sessionId`) and confirms the raw local audit
   file records both `caller` and `query`.
2. Runs `knolo receipt export <receipt-id> --config <knolo-mcp.json> --redact`
   and asserts `redacted: { caller: true }`, `receipt.caller === undefined`,
   and `receipt.query` is retained.
3. Runs `knolo receipt verify <bundle> --pack examples/glama/demo.v5` offline
   and confirms `ok: true`.
4. Tampers with two copies of the bundle to try to hide the query (replacing
   `receipt.query` with `[REDACTED]` and clearing
   `receipt.queryResult.plan.textQuery.terms`) and asserts that `knolo receipt
verify` fails closed (non-zero exit code) on both.

## Run offline

From the repository root after building `@knolo/core` and `@knolo/tools`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
node --test examples/receipt-redaction-walkthrough/walkthrough.mjs
```

You can also run the script directly with `node examples/receipt-redaction-walkthrough/walkthrough.mjs`, or mount the same pinned image over `@knolo/mcp@0.2.7`:

```bash
npx -y @knolo/mcp@0.2.7 --config knolo-mcp.json
```

See [Portable receipt bundle](../../docs/guides/receipt-bundle.md) for the
complete export, redaction, and verification reference.
