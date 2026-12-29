# Search, redact, and share a receipt

This offline example runs a local `knolo_search`, exports the resulting query
receipt as a portable bundle, redacts the caller identity, and verifies the
bundle against the pinned Knowledge Image. The query text remains in a
redacted bundle because it is part of the replay proof.

If the question is private, do not share the receipt. Redaction removes the
caller and record digest only. It is not a privacy filter for search terms.

## Run

From the repository root, after building `@knolo/core`, `@knolo/tools`, and
`@knolo/cli`:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
node examples/search-to-share/smoke.mjs
```

The smoke test uses `examples/glama/demo.v5` and its policy locally. It does
not contact a registry, call a model, or publish a pack. It checks all of the
following:

1. A local search writes an `openclaw-knolo-query-v1` receipt.
2. `knolo receipt export --redact` omits `caller` and `recordDigest`.
3. The query text remains and the redacted bundle verifies offline.
4. Removing or replacing the query causes verification to fail closed.

See [Portable receipt bundle](../../docs/guides/receipt-bundle.md) for the
bundle format and the complete export and verify commands.

## Sharing guidance

Share a receipt only when the query and returned evidence are intended for the
recipient. A valid receipt is an integrity check. It does not prove that a
claim is true.

---

Apache-2.0
