# Claim-level freshness receipt

A Knowledge Image proves integrity and provenance, not whether a policy or price is still current.
`knolo freshness` audits claim-level and source-file `review_by`, `owner`, and `source` metadata deterministically, with no model call and no network access.

It sits beside `knolo outdated`: `knolo outdated` checks pack-level registry versions, while `knolo freshness` checks claim- and file-level review freshness before packing or on a packed V5 Knowledge Image.

## Supported metadata

`knolo freshness` reads `review_by` (or `reviewBy`), `owner`, `source`, and optional `claim_id` (or `claimId`) from:

- Markdown YAML frontmatter (`--- ... ---`)
- Knolo citation headers (`source:`, `owner:`, `review_by:` before the first blank line)
- JSON claim objects, JSON arrays of claims, or `{ "owner": "...", "source": "...", "claims": [...] }`
- Explicit `.jsonl` or `.ndjson` files with one claim object per line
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

## Auditing a JSON Lines export

For a price catalog exported one record per line, save the following as
`prices.jsonl` and pass the file directly to the command.

```jsonl
{"id":"standard","owner":"pricing","source":"catalog","review_by":"2027-04-01"}
{"id":"promo","owner":"pricing","source":"catalog","review_by":"2026-11-30"}
```

```bash
knolo freshness prices.jsonl --as-of 2026-12-20 --out receipts/prices.json
knolo freshness verify receipts/prices.json
```

The first command writes a receipt and exits 1 because the promo expired.
Verification checks the receipt even when the audit found errors.

You can also list a `.jsonl` or `.ndjson` file in `knolo.config.json` under
`sources[].path`. Folder scans skip these extensions to avoid reading unrelated
logs. Each nonblank line counts as one claim, with the same metadata and ID rules
as a JSON array. Invalid JSON and non-object records report the file and physical
line number before a receipt is written.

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

## Programmatic API (`@knolo/core`)

- `extractFreshnessMetadataFromText(text)`
- `checkKnowledgeFreshnessEntriesV1(entries, options)`
- `checkKnowledgeImageFreshnessV5(bytes, options)`
- `verifyKnowledgeFreshnessReceiptV1(receipt, imageBytes?)`

A freshness receipt checks declared metadata against `--as-of`. It does not verify claim truth.
