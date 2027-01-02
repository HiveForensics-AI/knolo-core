# Verified answer

"Verified by Knolo" means `knolo receipt cite` checked a receipt bundle.
The check is an integrity check. It does not mean a claim is proven.
`SATISFIED` means evidence requirements were met when that record was
written. This object does not decide a claim.

The default object is `knolo-verified-answer-v1`. It is separate from
`knolo-receipt-bundle-v1`. A host may paste it under a sentence. The v1
object covers the bundle file and the pack pin. It does not cover the
sentence. When `--answer` is given, cite writes `knolo-verified-answer-v2`,
which also stores `answerSha256` and the receipt ids and digests behind
that answer. v2 shows which evidence was used for an answer. It does not
decide that the answer is correct.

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
    "reference": "hiveforensicsai/eu-ai-act-engineering-readiness@1.0.0"
  }
}
```

The schemas are
[`knolo-verified-answer-v1.schema.json`](../../schemas/receipts/knolo-verified-answer-v1.schema.json)
and
[`knolo-verified-answer-v2.schema.json`](../../schemas/receipts/knolo-verified-answer-v2.schema.json).
The bundle itself is described in [Portable receipt bundle](receipt-bundle.md).
The receipt journal is described in [Receipt journal](receipt-journal.md).

## Cite a checked bundle

`cite` runs the same check as `knolo receipt verify`, then prints the object.
`--pack` is an image file, or `publisher/slug@version` from `knolo.lock.json`
and the local cache. Cite does not contact a registry. A failed check exits
non-zero, prints no object, and writes nothing. `--out` is optional, and it
refuses to overwrite an existing file.

```bash
node packages/cli/bin/knolo.mjs receipt cite refund.receipt.json --pack ./skills.v5
node packages/cli/bin/knolo.mjs receipt cite refund.receipt.json \
  --pack hiveforensicsai/eu-ai-act-engineering-readiness@1.0.0 \
  --out verified-answer.json
```

## Bind an answer

`--answer` reads a UTF-8 file. Line endings are normalized to `\n` before
hashing. The record stores the digest, not the answer text.

```bash
node packages/cli/bin/knolo.mjs receipt cite refund.receipt.json \
  --pack ./skills.v5 \
  --answer answer.txt \
  --out verified-answer-v2.json
node packages/cli/bin/knolo.mjs receipt cite \
  --verify-answer verified-answer-v2.json \
  --answer answer.txt \
  --pack ./skills.v5 \
  --receipt refund.receipt.json
```

Repeat `--receipt` when several bundles back one answer. Changing one
character of the answer or swapping a referenced bundle makes verification
fail. Without an answer, `cite` still prints v1.

For a Cortex answer, pass `--cortex-answer trace.json` to both commands
above. Use the file that `knolo cortex ask ... --out trace.json` writes,
or pass the standalone answer object. The text in `answer.txt` must match
the answer's `text` field, including any final newline.

For a full trace, Knolo checks its structure and recomputes its roots before
using the nested answer. The v2 record stores the structured answer's
`answerRoot`. Use `knolo cortex verify` to replay the trace against the image.

These commands need a bundle and an image that already exist. The receipt
tests build that fixture. `knolo receipt cite` is in the published
`@knolo/cli@6.2.14` tarball. This page does not call the public registry, and
it does not add an MCP tool.
