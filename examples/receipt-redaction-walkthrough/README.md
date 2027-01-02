# Search-to-share receipt walkthrough with redaction

This example runs a local `knolo_search`, exports the query receipt with
`--redact`, verifies the portable bundle offline, and shows that hiding the
query text fails closed. It complements
[Portable receipt bundle](../../docs/guides/receipt-bundle.md), where the
bundle format and redaction rules are defined.

A receipt is an integrity check. It does not mean a claim is proven.

> **Warning:** if the question is private, do not share the receipt.
> `--redact` omits the caller and `recordDigest`, but the query text stays.
> Search terms live in `queryResult.plan`, and that plan is part of the proof.

## What the walkthrough does

1. Builds a temporary `knolo-mcp.json` that mounts the pinned
   [`../glama/demo.v5`](../glama/README.md) image and its policy.
2. Starts a local `knolo-mcp` stdio server and calls `knolo_search` for
   `refunds`.
3. Exports the query receipt with `knolo receipt export <receipt-id> --redact`.
   The bundle sets `redacted: { "caller": true }` and drops `caller` and
   `recordDigest`. The query text and query plan are retained.
4. Verifies the bundle with `knolo receipt verify <bundle> --pack <image>`.
   Verification replays `queryResult` and checks `authorization` offline.
5. Edits a copy of the bundle so the query text is replaced with
   `[redacted]`, then verifies it again. The check fails closed because the
   query text no longer matches the replayed plan.

## Run offline

From the repository root:

```bash
npm install
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/receipt-redaction-walkthrough/walkthrough.mjs
```

The same script is a `node:test` file and runs in `npm test`:

```bash
node --test examples/receipt-redaction-walkthrough/walkthrough.mjs
```

Everything happens under a temporary directory and no registry is contacted.
The example matches the pinned packages `@knolo/mcp@0.2.7`,
`@knolo/cli@6.2.14`, and `@knolo/core@6.2.8`, and reads the image pins from
[`../glama/pins.json`](../glama/pins.json).

## Related

- [Portable receipt bundle](../../docs/guides/receipt-bundle.md) for the
  bundle envelope, `--redact`, verify, and stability rules.
- [`examples/ci-receipt-verify`](../ci-receipt-verify/README.md) for verifying
  a committed receipt bundle in CI.
- [`examples/receipt-bundle`](../receipt-bundle/README.md) for checking a
  bundle in a browser.
