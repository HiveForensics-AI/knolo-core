# Search-to-share receipt walkthrough with redaction

> **Warning:** `--redact` omits `caller` and `recordDigest`, **not** the query text. Search terms remain in `receipt.query` and `receipt.queryResult.plan` because they are part of the replay proof. **If the question itself is private, do not share the receipt.**

This example complements [Portable receipt bundle](../../docs/guides/receipt-bundle.md) with an end-to-end offline walkthrough:

1. Run a local `knolo_search` against a pinned V5 image via `@knolo/mcp` (`stdio`).
2. Export the generated query receipt with `--redact`:
   ```bash
   node packages/cli/bin/knolo.mjs receipt export <receipt-id> \
     --config knolo-mcp.json \
     --redact \
     --out shareable.receipt.json
   ```
   - `redacted` is `{ "caller": true }`.
   - `receipt.caller` and `receipt.recordDigest` are omitted.
   - `receipt.query` and `receipt.queryResult.plan` are retained.
3. Verify the redacted bundle offline against the pinned image:
   ```bash
   node packages/cli/bin/knolo.mjs receipt verify shareable.receipt.json --pack pack.v5
   ```
4. Confirm fail-closed behavior if someone attempts to hide or strip the query (`receipt.query` or `receipt.queryResult.plan`): `knolo receipt verify` rejects the tampered bundle with a non-zero exit code.

## Run locally

Build `@knolo/core`, `@knolo/cli`, and `@knolo/mcp` first, then run:

```bash
node examples/receipt-redaction/walkthrough.mjs
```
