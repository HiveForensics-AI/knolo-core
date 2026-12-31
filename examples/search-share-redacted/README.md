# Search, redact, and verify a receipt

This offline walkthrough calls the real local `knolo_search` MCP tool against
the pinned Glama demo image, exports the resulting query receipt with
`knolo receipt export --redact`, and verifies the portable bundle against the
image with `knolo receipt verify`. It also edits a temporary copy to remove
the query and confirms verification rejects it.

## Run

From the repository root, with Node.js 20 or newer and dependencies installed:

```bash
npm install
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/search-share-redacted/smoke.mjs
```

The smoke test writes its generated MCP config, audit receipt, bundles, and
verification inputs under the operating system's temporary directory, then
removes them. It needs no network service, model, API key, or private fixture.

The receipt redaction option omits the caller and original record digest; it
does **not** redact the query. Search terms are part of the verifiable plan,
so verification fails closed if the query text is removed. If the question is
private, do not share the receipt at all. A receipt is an integrity check: it
does not prove that a claim is true.
