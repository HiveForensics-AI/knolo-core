# Portable receipt bundle

A receipt is an integrity check. It does not mean a claim is proven.
`SATISFIED` means evidence requirements were met when that record was
written. This bundle does not decide a claim.

`knolo receipt` exports a record written by `knolo_search` or by an evidence
tool, then checks that bundle on another machine. The check uses the bundle
and the pinned image. It does not use a local receipt id. It does not contact
a registry, rebuild the image, or add an MCP tool. A pasteable pointer to
that bundle is in [Verified answer](verified-answer.md).

## What travels in the bundle

The envelope version is `knolo-receipt-bundle-v1`. The `type` field is
`openclaw-knolo-query-v1` or `knolo-mcp-evidence-receipt-v1`.

The image commits `policyRoot` and does not store the policy JSON. The bundle
carries the policy, the principal used for that check, and the pack pin
(`byteSha256`, `stateRoot`, and `publisher/slug@version` when you pass
`--pack-ref`). Verify recomputes `knowledgePolicyRootV5` and compares it with
the image. For a query receipt it also replays the query result and the
authorization decision.

## Export

```bash
knolo receipt export qr_0123456789abcdef01234567 \
  --config knolo-mcp.json \
  --pack-ref hiveforensicsai/eu-ai-act-engineering-readiness@1.0.0 \
  --out refund.receipt.json
```

`--audit-dir` names the directory of `<receipt-id>.json` when you do not pass
`--config`. `--policy` names the policy file when the config mount does not.
A query receipt uses `authorization.principal`. An evidence receipt has no
authorization principal, so export requires `--principal`. A failed export
writes nothing. `--out` refuses to overwrite an existing file, like the other
`knolo` commands; choose a new path or remove the old bundle first.

Output files are published without replacement from complete temporary files.
The output filesystem must support hard links; publication fails if it does
not. A concurrent export's file is preserved, including when a batch rolls
back its own outputs after a conflict.

To batch-export every qualifying `openclaw-knolo-query-v1` receipt from an
`auditDir` into portable bundles plus a `manifest.json` index before retention
removes them:

```bash
knolo receipt export --all \
  --config knolo-mcp.json \
  --out ./exported-receipts \
  --redact
```

Batch export skips non-query records (such as evidence receipts, non-JSON files,
and subdirectories) and lists them under `skipped` in `manifest.json`. If any
qualifying query receipt fails validation or replay verification, the batch
fails closed and writes nothing.

A reviewer-readable HTML report from that directory is described in
[Receipt report](receipt-report.md).

## Verify

```bash
knolo receipt verify refund.receipt.json --pack ./skills.v5
knolo receipt verify refund.receipt.json --pack hiveforensicsai/eu-ai-act-engineering-readiness@1.0.0
```

`--pack` is an image file, or `publisher/slug@version` resolved through
`knolo.lock.json` and the local cache. A missing cache entry stops. Verify
does not call the registry. The image bytes must match `pack.byteSha256`, and
the mounted `stateRoot` must match the pin. For another image, the error names
the pack reference and the SHA-256 of the image that the bundle was made for.

## Redaction

`--redact` omits `caller` and sets `redacted` to `{ "caller": true }`. The
query text stays. Search terms live in `queryResult.plan`, and that plan is
part of the proof. If the question itself is private, do not share the
receipt.

New receipts store a 32-byte `callerSalt` and
`callerCommitment = digestDomain('receipt-field-caller', canonicalCbor({ salt, caller }))`.
The record digest covers the public fields plus that commitment, so it stays
the same after redaction removes the caller and the salt. A redacted copy of
a new receipt keeps `recordDigest` and `callerCommitment`. Changing any
remaining field, the commitment, or the digest fails verify.

Existing stored receipts are not rewritten. A redacted export of one of those
legacy receipts still omits `caller` and `recordDigest`. Verify reports that
copy as `legacy-redacted` and does not check a record digest. `knolo receipt
verify --strict` and `knolo receipt cite --strict` reject legacy-redacted
bundles.

A redacted query bundle still replays `queryResult` and `authorization`.

If you already have a portable bundle and the V5 image, you can make a
caller-redacted copy without the original audit directory or a CLI export:

```js
import { redactKnoloReceiptBundleV1 } from '@knolo/core';

const copy = redactKnoloReceiptBundleV1(bundle, imageBytes);
const json = JSON.stringify(copy);
```

The helper verifies the original query or evidence bundle **before** removing
the caller. For a receipt that already has a caller commitment, it keeps
`recordDigest` and `callerCommitment` and drops `caller` and `callerSalt`.
For a legacy receipt it still drops `caller` and `recordDigest`. It throws if
verification fails or the caller was already redacted. The copy is
independent of the original. Review the query, principal, policy and other
retained fields before sharing. A citation for the original file does not
identify the new bytes.

## Evidence receipts

`knolo-mcp-evidence-receipt-v1` uses the same envelope. Verify checks
`recordDigest` and the image pins. `recordDigest` is the SHA-256 hex of the
sorted-key JSON record, without a `sha256-` prefix. Query receipts use a
different digest: `digestDomain('openclaw-query-receipt', canonicalCbor(...))`,
written as `sha256-` plus hex.

Evidence verify does not replay `knolo_kar_evaluate`, `knolo_kar_verify`,
`knolo_cortex_verify`, `knolo_kite_evaluate`, or `knolo_kite_verify`. A
matching digest means the record and the pins agree. It does not mean the
outcome is true.

## V4 receipts

`receipt-v1` is the V4 pack receipt. `knolo explain` and `verifyReceipt` check
it against a V4 pack. The replay hash is `sha256-` plus the SHA-256 of
`JSON.stringify` of the receipt without `replayHash` and `verified`, with the
keys in the order that `queryWithReceipt` writes. `verifyReceipt` puts the keys
back in that order, so a receipt can be stored in a PostgreSQL `jsonb` column.
The portable bundle does not wrap `receipt-v1`, and this work does not change
that replay hash. The schema is
[`receipt-v1.schema.json`](../../schemas/receipts/receipt-v1.schema.json).

## Schemas

| Record           | Schema                                                                                                          |
| ---------------- | --------------------------------------------------------------------------------------------------------------- |
| Query receipt    | [`openclaw-knolo-query-v1.schema.json`](../../schemas/receipts/openclaw-knolo-query-v1.schema.json)             |
| Evidence receipt | [`knolo-mcp-evidence-receipt-v1.schema.json`](../../schemas/receipts/knolo-mcp-evidence-receipt-v1.schema.json) |
| Bundle           | [`knolo-receipt-bundle-v1.schema.json`](../../schemas/receipts/knolo-receipt-bundle-v1.schema.json)             |
| V4 receipt       | [`receipt-v1.schema.json`](../../schemas/receipts/receipt-v1.schema.json)                                       |

## Stability

These stay fixed for this bundle version:

- The version string `knolo-receipt-bundle-v1`.
- The unredacted query record and the unredacted evidence record that the
  digest covers.
- The query `recordDigest` algorithm above.
- The evidence `recordDigest` algorithm above.
- The V4 `receipt-v1` replay hash.

A later addition can put a new optional field on the bundle envelope. This
verifier rejects unknown envelope fields until it is updated to name that
field. Old bundles stay valid because they do not carry the new field.
Unredacted record bytes that the digest covers do not gain or lose fields in
a minor release.

## Browser

`verifyKnoloReceiptBundleV1` lives in the `@knolo/core` runtime entry, so a
page can check a bundle locally. The sample is
[`examples/receipt-bundle`](../../examples/receipt-bundle/README.md). The page
reads files you pick. It does not send them anywhere.
