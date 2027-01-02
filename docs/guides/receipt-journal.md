# Receipt journal

A receipt is an integrity check. It does not mean a claim is proven.
The journal proves that the receipt history is intact. It does not prove
that a receipt's content is true. `recordedAt` is local-clock time, not a
trusted timestamp.

Each audit directory can keep `journal.jsonl`. Every line is a
`knolo-receipt-journal-v1` entry. A receipt entry stores `seq`,
`receiptId`, `receiptSha256` of the stored receipt bytes,
`prevEntrySha256`, `recordedAt`, and `entrySha256`. `entrySha256` is the
SHA-256 of the canonical JSON entry without that field. Object keys sort
the same way as other Knolo JSON receipts.

The first write into an audit directory that has no journal starts one.
If receipts already exist, that write first builds the journal from those
receipts in file order, then appends the new receipt. Operators can also
run:

```bash
knolo receipt journal migrate --audit-dir ./audit
```

## Verify

```bash
knolo receipt journal verify --audit-dir ./audit
knolo receipt journal verify --config knolo-mcp.json
```

Verify walks the chain from the first entry, recomputes each receipt
digest, and reports the first broken link, missing receipt, or changed
receipt. Archived receipts still verify. Receipts recorded as pruned are
reported as pruned. The command exits non-zero on failure.

## Retention and prune

When `maxAuditRecords` or `maxAuditBytes` is reached, the oldest live
receipts move to `audit/archive/` instead of being deleted. Their journal
entries stay. To delete archived receipts, run an explicit prune:

```bash
knolo receipt journal prune --audit-dir ./audit
```

Prune verifies the existing journal and checks each selected archived receipt
against its recorded digest before appending the entry or deleting any file.
It refuses modified receipts and duplicate selections. The prune entry retains
the original receipt ids and digests so the gap stays visible. Verification
rejects prune records that reference an unknown or different-digest receipt.

If deletion is interrupted after the prune entry is written, verification
reports the remaining archived receipt as still present. Repeat the prune
command (including the same receipt ids for an explicit selection) to finish
deleting matching archived bytes without creating a second prune entry.
Older journals with repeated identical entries from a retry still verify.
A changed receipt, or a receipt that reappears in the live directory, is not
deleted by this recovery path.

## Checkpoints

Signing is optional. Unsigned journals still verify.

```bash
knolo receipt journal checkpoint --audit-dir ./audit --key key.json
```

`--key` is a JSON file with a base64 `privateKey` or `seed`, the same
shape used by composition signing. Checkpoints are stored in
`journal.checkpoints.jsonl`. Verify checks any checkpoints it finds. A
checkpoint over a changed journal fails.

The schema files are
[`knolo-receipt-journal-v1.schema.json`](../../schemas/receipts/knolo-receipt-journal-v1.schema.json)
and
[`knolo-receipt-journal-checkpoint-v1.schema.json`](../../schemas/receipts/knolo-receipt-journal-checkpoint-v1.schema.json).
