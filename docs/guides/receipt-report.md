# Receipt report

A receipt is an integrity check. It does not mean a claim is proven.
The HTML report is for a reviewer who should not have to read bundle JSON.
It shows which knowledge version and evidence were used. It does not mean
the content is true.

```bash
knolo receipt export --all --config knolo-mcp.json --out ./exported-receipts --redact
knolo receipt report --from ./exported-receipts --pack ./skills.v5 --out report.html
knolo receipt report verify --report report.html --from ./exported-receipts --pack ./skills.v5
```

`--pack` is an image file, or `publisher/slug@version` from `knolo.lock.json`
and the local cache. The report does not contact a registry.

The HTML file is self-contained. It has no external stylesheet, script, or
image. The header records generation time, receipt count, pack pins, and the
export manifest digest. Each receipt shows its id, time, query, cited
sources and spans, pack pin, and verification result. Summary counts cover
verified, failed, and redacted receipts.

`--redact` on the export omits caller identity. The report follows that
choice and shows the verification level: `record-digest` when the remaining
fields still match the record digest, or `legacy-redacted` when an older
redacted bundle has no digest check. It also omits absolute paths, tokens,
and environment details. The query text stays, because the plan is part of
the proof.

`--previous` adds a changes section: receipts added since the earlier
export, and pack pin changes. `--audit-dir` adds the journal verify result.
`--answers` adds answer-binding records found in that directory.

A tampered bundle is shown as failed. `report verify` recomputes the bundle
checks and the embedded digests, and exits non-zero on mismatch.

The schema is
[`knolo-receipt-report-v1.schema.json`](../../schemas/receipts/knolo-receipt-report-v1.schema.json).
The export directory is described in [Portable receipt bundle](receipt-bundle.md).
