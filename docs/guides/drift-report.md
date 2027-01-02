# Monthly drift report

A packed Knowledge Image proves integrity and provenance. It does not prove
that the content is still current. `knolo drift` writes one monthly report
for changed sources, overdue claims, and newer pack versions.

```bash
knolo drift --month 2027-01 --as-of 2027-01-31 --sources ./docs --out ./drift-2027-01
knolo drift --previous ./drift-2027-01/drift.json --out ./drift-2027-02
```

With no `--month`, the command uses the previous calendar month in UTC.
`--as-of` defaults to the last day of that month.

The first run records a source baseline of relative paths and SHA-256
digests. Later runs compare against `--previous` and mark findings as new,
still open, or resolved. The report does not scan `drift.json` or
`drift.html` as sources.

The report lists each overdue claim with its owner from `knolo freshness`.
A file with two claims has two rows, such as `rules.json#billing` and
`rules.json#notice`. Resolving one leaves the other open. Comparisons with
older reports use their saved `claimId` when available. Use a stable, unique
ID for each claim in a file. If two entries share an ID, the report cannot
assign an owner to a finding and stops with an error.

Pack checks reuse `knolo outdated` and
lockfile history from `knolo lock history`. `--offline` makes no registry
calls and marks registry checks as `not checked`. An unchecked pack is never
reported as up to date.

`--receipts` can link an export directory to sources that later changed.
`--audit-dir` adds journal status when a journal is present.

The command is read-only on sources, packs, and the lockfile. It refuses to
overwrite an existing report directory. `--fail-on-drift` exits non-zero
when open findings remain.

A scheduler can run the same command each month:

```bash
0 6 1 * * knolo drift --offline --out ./drift-$(date -u +\%Y-\%m)
```

The JSON format is versioned as `knolo-drift-report-v1` so a later alert
service can read it. This command does not send email, chat, or webhooks.

The schema is
[`knolo-drift-report-v1.schema.json`](../../schemas/drift/knolo-drift-report-v1.schema.json).
