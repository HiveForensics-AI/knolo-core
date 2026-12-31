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

## Cite several receipts in a report

In a checkout with the bibliography command, give the CLI the receipt bundles
for one image. The command checks each distinct bundle against that image
locally and emits a [CSL JSON bibliography](https://pandoc.org/MANUAL.html#specifying-bibliographic-data).
You can use the same local file or cached reference as for `receipt cite`.

```sh
node packages/cli/bin/knolo.mjs receipt bibliography refund.receipt.json delivery.receipt.json \
  --pack ./skills.v5 --out refs.json
```

Each entry describes a receipt as a dataset. The citation key is `knolo-`
followed by the full SHA-256 hex of the bundle file, including any UTF-8 byte
order mark. Identical copies appear once, in first-seen order. Reformatting
the JSON changes the key. The note records the image pin, whether a query
was replayed and whether the caller was redacted. Evidence tools are never
rerun. The bibliography omits filenames, pack names, queries, principals,
callers and excerpts. The stable hashes can still link two reports.

With Pandoc installed, cite the first receipt in a short report and check
the rendered reference. Keep the JSON alongside the report because some
citation styles omit notes.

```sh
key=$(node -p 'require("./refs.json")[0].id')
printf 'Retrieval record [@%s].\n' "$key" | pandoc --citeproc --bibliography=refs.json -t plain
```

A failed check prints no entries and creates no bibliography. An existing
output file is left alone. Keep the original bundles and image for future
verification. A bibliography entry cannot verify a report's conclusions.
