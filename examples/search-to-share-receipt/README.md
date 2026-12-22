# Search-to-share receipt walkthrough with redaction

Runnable companion to [Portable receipt bundle](../../docs/guides/receipt-bundle.md) showing what `knolo receipt export --redact` removes, what it keeps, and why hiding the query fails closed.

> **Privacy warning:** `--redact` omits `caller` and `recordDigest`, **not** the question. Both `receipt.query` and the normalized search terms inside `receipt.queryResult.plan` stay in the bundle because `knolo receipt verify` replays that query plan against the pinned Knowledge Image. **If the question itself is private, do not share the receipt.**

## What the walkthrough runs

1. Builds a temporary V5 Knowledge Image in `os.tmpdir()` with `@knolo/box` and mounts it in `@knolo/mcp` (`knolo-mcp.mjs`).
2. Calls `knolo_search` over stdio JSON-RPC to record a real `openclaw-knolo-query-v1` audit receipt (`qr_...`).
3. Exports both an unredacted bundle and a `--redact` bundle with `knolo receipt export`:
   - Confirms `receipt.caller` and `receipt.recordDigest` are removed and `redacted` is `{ "caller": true }`.
   - Confirms `receipt.query` and `receipt.queryResult.plan.textQuery.terms` remain intact.
4. Verifies the redacted bundle offline with `knolo receipt verify` (`integrity: "record-and-replay"`, `redactedCaller: true`) and prints a `knolo-verified-answer-v1` pointer with `knolo receipt cite`.
5. Attempts three query-hiding mutations on copies of the redacted bundle (deleting `receipt.query`, replacing `receipt.query` with `"[REDACTED]"`, and emptying `queryResult.plan.textQuery.terms`) and confirms both `knolo receipt verify` and `knolo receipt cite` fail closed with non-zero exit status and no citation output.

## Run from the repository root

Build `@knolo/core`, `@knolo/box`, `@knolo/tools`, and `@knolo/mcp` first (`npm run build`), then run:

```bash
node examples/search-to-share-receipt/walkthrough.mjs
node --test examples/search-to-share-receipt/smoke.mjs
```

All temporary fixtures are created under `os.tmpdir()` and removed on exit. No network or public registry calls are made.
