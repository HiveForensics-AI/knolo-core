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
`@knolo/cli@6.2.11` tarball. This page does not call the public registry, and
it does not add an MCP tool.

## Check a saved citation

The source checkout adds `--check`. The published `@knolo/cli@6.2.11`
supports `cite` without this option.

Two bundles can verify against the same image. For example, a redacted
export and the original have different file hashes. To check which one
accompanied an answer, save the pointer from that answer as
`verified-answer.json` and run this checkout's CLI.

```bash
node packages/cli/bin/knolo.mjs receipt cite refund.receipt.json \
  --pack ./skills.v5 --check verified-answer.json
```

The CLI verifies the bundle against the pack, then compares the saved JSON
object with the pointer it would print. Key order and indentation in the
pointer can change. Extra or missing fields, including a different or
omitted pack reference, fail the check. The bundle must match byte for
byte, even its line endings.

On success the command prints the usual pointer. On failure it exits
non-zero with empty stdout. `--check` writes no files and cannot be used
with `--out`. Keep the original pointer independently of the bundle.
Regenerating both together cannot detect a mix-up. The check covers
only the citation. Review the accompanying text separately.
