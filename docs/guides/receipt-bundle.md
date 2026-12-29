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
  --pack-ref hiveforensicsai/refund-notes@1.0.0 \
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

## Verify

```bash
knolo receipt verify refund.receipt.json --pack ./skills.v5
knolo receipt verify refund.receipt.json --pack hiveforensicsai/refund-notes@1.0.0
```

`--pack` is an image file, or `publisher/slug@version` resolved through
`knolo.lock.json` and the local cache. A missing cache entry stops. Verify
does not call the registry. The image bytes must match `pack.byteSha256`, and
the mounted `stateRoot` must match the pin.

## Preview a pack update

A search can still return five results after a rebuild and lose the passage
you cited. Before changing a mount, run the saved search against a local V5
candidate with the same principal, policy, joins, ordering and limit.

```bash
knolo receipt impact refund.receipt.json --pack ./skills.v5 --candidate ./next.v5
```

The command first verifies the query bundle against the original `--pack`.
It then runs the recorded plan on the candidate and evaluates the policy
again. A different policy root stops the comparison. Evidence receipts
cannot be replayed. The command reads local files only and leaves the
original receipt and mount untouched.

- Exit 0 means the decision and ordered allowed hits stayed the same. An
  unrelated edit can change the image pin without changing those results.
- Exit 3 means the decision or ordered allowed hits changed. Review the JSON
  report before adopting the new image.
- Exit 1 means the comparison failed. No impact report was produced.

The report includes both pins and the counts of hits added and removed.
A hit includes its joined IDs. `firstChangedRank` counts from 1 and is
`null` if the allowed list is unchanged. `missingSpanIndexes` counts from 0
in the original `receipt.returned` array. For example, `[0, 2]` flags the first
and third spans because their primary objects left the allowed result. An
object pushed beyond the query limit counts as missing even if it still
exists in the candidate. A change only to a join can leave all spans present.

The report omits query text, caller, principal, object IDs and excerpts.
It does not issue a receipt for the candidate. Keep the original pin with
the original citation. Run a new search to cite the replacement.

### Check a batch before changing the mount

For a single-pack export, pass the manifest from the earlier `export --all`
example. Keep the listed bundles next to the manifest.

```bash
knolo receipt impact --all ./exported-receipts/manifest.json \
  --pack ./skills.v5 --candidate ./next.v5
```

The command checks the exact bytes of each listed bundle against its digest
and verifies the bundle against the original pack. An empty list, a missing
file or a bundle from another image fails the whole run with exit 1 and no
partial report. A manifest covers only its listed entries. Keep it with the
export, since it cannot prove that no records were omitted.

`reports` follows manifest order. `checkedCount` counts verified queries,
`changedCount` counts those that changed and `skippedCount` repeats the
number of items skipped at export. Exit 3 means at least one query changed.
For each changed query, use `receiptId` and `missingSpanIndexes` to review
the affected citations, even when the hit count stayed the same.

## Redaction

`--redact` omits `caller` and `recordDigest`, and sets `redacted` to
`{ "caller": true }`. The query text stays. Search terms live in
`queryResult.plan`, and that plan is part of the proof. If the question
itself is private, do not share the receipt.

A redacted query bundle still replays `queryResult` and `authorization`. The
original `recordDigest` covered `caller`, so the redacted copy drops the
digest instead of inventing a new one.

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
`JSON.stringify` of the receipt without `replayHash` and `verified`. The
portable bundle does not wrap `receipt-v1`, and this work does not change that
replay hash. The schema is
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
