# Search, redact, verify, and share a receipt

This offline example calls `knolo_search` on a local stdio MCP server, exports
the resulting receipt with caller metadata redacted, verifies the portable
bundle against its pinned image, and confirms that hiding the query makes
verification fail closed.

**Privacy warning:** `--redact` removes caller metadata; it does not hide the
query. Search terms are part of the replayable proof and remain in the bundle.
If the question itself is private, do not export or share its receipt.

From the repository root, build the required packages and run the example:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
npm run build --workspace @knolo/mcp
node examples/search-to-share/run.mjs
```

No registry, model, API key, or network connection is needed. The example uses
the committed `examples/glama/demo.v5` image and policy. It creates a temporary
MCP config and audit directory, starts the server over stdio, searches for the
public demo phrase `enterprise refunds`, then runs the CLI export and verify
commands. The final output reports `hiddenQueryRejected: true` only after a
modified bundle without its query has been rejected by `knolo receipt verify`.

The shareable output is temporary and removed when the script exits. To keep a
bundle for your own public, non-sensitive query, adapt the script to write it
to an explicit destination and review the query and caller data before sharing.

A valid receipt proves integrity and matching pins, not that an answer is true.
See the [portable receipt bundle guide](../../docs/guides/receipt-bundle.md)
for export, redaction, and verification details.

---

## License

Apache-2.0
