# Search-to-Share Receipt Walkthrough with Redaction

This example complements [`docs/guides/receipt-bundle.md`](../../docs/guides/receipt-bundle.md) with an offline, runnable walkthrough showing how to run a local `knolo_search`, export a shareable query receipt with `--redact`, verify and cite the bundle, and confirm that hiding the query fails closed.

> **Privacy warning — read before sharing:** `--redact` removes `caller` (agent id, run id, session id) and `recordDigest`, and sets `"redacted": { "caller": true }`. **The query text stays in the bundle** because search terms live inside `queryResult.plan`, which is replayed during verification. **If the question itself is private, do not share the receipt.**

A receipt is an integrity check over the pinned Knowledge Image, policy, and query replay. It does not mean a claim inside the pack is proven.

## What This Walkthrough Runs

1. **Build & pin** a two-chunk V5 Knowledge Image and deny-default policy locally.
2. **Search** via `KnoloOpenClawService.search(...)` (`knolo_search`) with a private caller identity (`agentId`, `runId`, `sessionId`), writing an `openclaw-knolo-query-v1` audit record (`qr_*`).
3. **Export** both:
   - an unredacted bundle (keeps `caller` and `recordDigest`), and
   - a redacted bundle via `knolo receipt export <receipt-id> --config knolo-mcp.json --redact --out redacted.receipt.json` (omits `caller` and `recordDigest`, keeps `query`).
4. **Verify & cite** the redacted bundle via `knolo receipt verify` and `knolo receipt cite`, confirming `redactedCaller: true`, `integrity: "record-and-replay"`, and a valid `knolo-verified-answer-v1` object.
5. **Fail-closed tamper checks**: Attempts to hide the query after export by (a) deleting `receipt.query`, (b) replacing `receipt.query` with `"[REDACTED]"`, or (c) scrubbing `receipt.queryResult.plan` terms — proving that both `knolo receipt verify` and `verifyKnoloReceiptBundleV1` reject every modified bundle.

## Run Locally (Offline)

From the repository root, after building `@knolo/core` and `@knolo/tools` (Node.js 20+):

```bash
npm run build --workspace @knolo/core --workspace @knolo/tools
node examples/receipt-redaction-walkthrough/walkthrough.mjs
node --test examples/receipt-redaction-walkthrough/smoke.mjs
```

No network access, external API keys, hosted vector database, or registry calls are used.

---

## License

Apache-2.0
