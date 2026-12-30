# Verified answer

"Verified by Knolo" means `knolo receipt cite` checked a receipt bundle.
The check is an integrity check. It does not mean a claim is proven.
`SATISFIED` means evidence requirements were met when that record was
written. This object does not decide a claim.

The object is `knolo-verified-answer-v1`. It is separate from
`knolo-receipt-bundle-v1`. A host may paste it under a sentence. The object
covers the bundle file and the pack pin. It does not cover the sentence.

`bundleSha256` is `sha256-` plus the SHA-256 hex of the bundle file bytes.
`pack.byteSha256` and `pack.stateRoot` come from that bundle. `reference` is
present only when the bundle already has `pack.reference`.

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "pack": {
    "byteSha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    "stateRoot": "sha256-0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    "reference": "hiveforensicsai/refund-notes@1.0.0"
  }
}
```

The schema is
[`knolo-verified-answer-v1.schema.json`](../../schemas/receipts/knolo-verified-answer-v1.schema.json).
The bundle itself is described in [Portable receipt bundle](receipt-bundle.md).

## Cite a checked bundle

`cite` runs the same check as `knolo receipt verify`, then prints the object.
`--pack` is an image file, or `publisher/slug@version` from `knolo.lock.json`
and the local cache. Cite does not contact a registry. A failed check exits
non-zero, prints no object, and writes nothing. `--out` is optional, and it
refuses to overwrite an existing file.

```bash
node packages/cli/bin/knolo.mjs receipt cite refund.receipt.json --pack ./skills.v5
node packages/cli/bin/knolo.mjs receipt cite refund.receipt.json \
  --pack hiveforensicsai/refund-notes@1.0.0 \
  --out verified-answer.json
```

These commands need a bundle and an image that already exist. The receipt
tests build that fixture. `knolo receipt cite` is in the published
`@knolo/cli@6.2.14` tarball. This page does not call the public registry, and
it does not add an MCP tool.

## Paste a citation into a report

Run this command from a checkout that includes the Markdown option.

```bash
node packages/cli/bin/knolo.mjs receipt cite refund.receipt.json \
  --pack ./skills.v5 --format markdown --out citation.md
```

Paste the blockquote under the result. It includes the bundle SHA-256, image
SHA-256 and state root. It omits the pack reference, query, caller, principal,
paths and excerpts. The bundle itself can still contain private data.

The note tells readers whether Knolo replayed a query and checked its
authorization or checked an evidence record without running the tool again.
It also says when caller redaction removed the record digest. A reader with
the original files can rerun the command without `--out` and compare all
three digests. Changing even the line endings of the bundle changes its hash.
Review the claim separately.

Use `--format json` or omit `--format` for the original
`knolo-verified-answer-v1` object, including the optional pack reference.
The [meteor example](../../examples/receipt-bundle/README.md#reproduce-a-markdown-report)
shows how to recalculate the numbers next to a citation.
