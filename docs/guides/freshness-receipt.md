# Claim-level freshness receipt

A Knowledge Image proves integrity and provenance, not whether a policy or price is still current.
`knolo freshness` audits claim-level and source-file `review_by`, `owner`, and `source` metadata deterministically, with no model call and no network access.

It sits beside `knolo outdated`: `knolo outdated` checks pack-level registry versions, while `knolo freshness` checks claim- and file-level review freshness before packing or on a packed V5 Knowledge Image.

## Supported metadata

`knolo freshness` reads `review_by` (or `reviewBy`), `owner`, `source`, and optional `claim_id` (or `claimId`) from:

- Markdown YAML frontmatter (`--- ... ---`)
- Knolo citation headers (`source:`, `owner:`, `review_by:` before the first blank line)
- JSON claim objects, JSON arrays of claims, or `{ "owner": "...", "source": "...", "claims": [...] }`
- V5 Knowledge Image object metadata (`chunk`, `source`, and `claims` objects)

Dates must use strict UTC calendar `YYYY-MM-DD` format. Malformed or impossible dates (such as `2026-02-30`) fail closed as `invalid-review-by`.

## Pre-pack audit

Audit a source folder before `knolo build` or `knolo-box build`:

```bash
knolo freshness ./docs --as-of 2026-12-20 --out receipts/freshness.json --json
```

When no path is given, `knolo freshness` reads configured sources from `knolo.config.json`.

When `--out` is inside the scanned source tree, a valid receipt already at that exact output path is excluded from the next scan. An existing source file at the output path is never overwritten.

Useful CI gate options:

- `--as-of YYYY-MM-DD`: explicit reference date for deterministic results
- `--expiring-within <days>`: warning window for upcoming expirations (default `14`)
- `--fail-on-expiring`: promote `expiring-soon` findings from warning to error
- `--require-review-by`: promote `missing-review-by` from warning to error
- `--allow-missing-owner` / `--allow-missing-source`: downgrade missing owner/source to warning

The command exits `0` when `summary.errors === 0`, and exits `1` when any error finding occurs.

## Auditing a packed V5 Knowledge Image

Run the same command against a `.v5` or `.knolo` V5 Knowledge Image:

```bash
knolo freshness dist/knowledge.v5 --as-of 2026-12-20 --out dist/freshness.receipt.json
```

The emitted `knolo-freshness-receipt-v1` binds the image `sha256`, `stateRoot`, and byte length, and computes a canonical CBOR `receiptDigest`.

## Verifying a receipt

Verify the receipt digest offline, and optionally replay the check against the V5 image:

```bash
knolo freshness verify dist/freshness.receipt.json --pack dist/knowledge.v5 --json
```

### Checking for newly introduced errors

A team may already have expired claims. To see what changed, keep two receipts from the same audit scope and policy, outside the source tree. Run the audit with the same `--as-of` date on both revisions to isolate edits. Using different dates also captures the effect of time passing.

```bash
knolo freshness verify receipts/current.json --baseline receipts/previous.json
knolo freshness verify receipts/current.json --baseline receipts/previous.json --fail-on-new-errors --json
```

Both receipts must pass verification. With `--pack`, only the current receipt is replayed against the supplied image. For a release check, use a trusted baseline and audit the same set of sources on both sides.

The comparison counts each combination of subject ID, path, claim ID, finding code and severity. It retains duplicate counts and ignores changes to the countdown and wording. An expiring warning becoming an expired error adds an error. A different record with a new error still counts even if the total number of errors stays flat. Renames, changed V5 object IDs and deleted sources can remove a finding without fixing the underlying issue.

Text output shows signed changes in counts. JSON adds a `baseline` object with the prior date and digest, `newErrors`, `newWarnings`, the number of `unchanged` findings, and `changes` with counts before and after. `ok` still reports successful verification and `receiptOk` reports the current audit outcome. By default, a successful comparison exits 0. With `--fail-on-new-errors`, it exits 1 if any error was added. New warnings alone leave the exit code at 0. Invalid or incompatible receipts always fail.

## Programmatic API (`@knolo/core`)

- `extractFreshnessMetadataFromText(text)`
- `checkKnowledgeFreshnessEntriesV1(entries, options)`
- `checkKnowledgeImageFreshnessV5(bytes, options)`
- `verifyKnowledgeFreshnessReceiptV1(receipt, imageBytes?)`

A freshness receipt checks declared metadata against `--as-of`. It does not verify claim truth.
