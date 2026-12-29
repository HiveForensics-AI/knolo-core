# Search-to-share receipt walkthrough with redaction

This example shows how to run a local `knolo_search`, export the query
receipt, redact it for sharing, verify the redacted bundle, and watch the
check fail closed when someone tries to hide the query. It complements the
[Portable receipt bundle](../../docs/guides/receipt-bundle.md) guide with a
runnable walkthrough.

A receipt is an integrity check. It does not mean a claim is proven.

## Run

From the repository root, after the workspace packages are built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
node examples/search-redact-receipt/walkthrough.mjs
```

The walkthrough uses the committed
[`examples/glama/demo.v5`](../glama/README.md) image and policy. It writes
nothing to the repository and cleans up its temporary directory.

## What it shows

1. **Local search.** The service writes an audit record under `auditDir`
   that carries the caller and the query text before hits are returned.
2. **Redacted export.** `knolo receipt export --redact` omits `caller` and
   `recordDigest` and sets `redacted` to `{ "caller": true }`. The audit
   record and the shared bundle otherwise describe the same query.
3. **Verify.** `knolo receipt verify` checks the redacted bundle against the
   pinned image offline: `record-and-replay` integrity, `redactedCaller`
   reported as `true`.
4. **Hiding the query fails closed.** The redacted bundle has no record
   digest, so the verifier compares the query text against the replayed
   plan instead. An emptied query fails with `missing the query text`; a
   rewritten query fails with `query text does not match its plan`. The
   same plan tamper fails the replay itself.

## Warning

The query text stays in a redacted bundle, because the plan is part of the
proof. Search terms live in `queryResult.plan`. **If the question itself is
private, do not share the receipt.**
