# Claim-level freshness receipt

A Knowledge Image proves integrity and provenance, not whether a policy or price is still current.
`knolo freshness` audits claim-level and source-file `review_by`, `owner`, and `source` metadata deterministically, with no model call and no network access.

It sits beside `knolo outdated`: `knolo outdated` checks pack-level registry versions, while `knolo freshness` checks claim- and file-level review freshness before packing or on a packed V5 Knowledge Image.

## Supported metadata

`knolo freshness` reads `review_by` (or `reviewBy`), `owner`, `source`, and optional `claim_id` (or `claimId`) from:

- Markdown YAML frontmatter (`--- ... ---`)
- Knolo citation headers (`source:`, `owner:`, `review_by:` before the first blank line)
- The frontmatter of a file behind such a header with a `locator: lines 1-…`, as in the first chunk that `knolo-box build` makes from the file
- JSON claim objects, JSON arrays of claims, or `{ "owner": "...", "source": "...", "claims": [...] }`
- V5 Knowledge Image object metadata (`chunk`, `source`, and `claims` objects)

The claim graph that `buildPack()` adds to a pack is not checked in a migrated image. It is derived from the documents, which are checked themselves.

Dates must use strict UTC calendar `YYYY-MM-DD` format. Malformed or impossible dates (such as `2026-02-30`) fail closed as `invalid-review-by`.

## Pre-pack audit

Audit a source folder before `knolo build` or `knolo-box build`:

```bash
knolo freshness ./docs --as-of 2026-12-20 --out receipts/freshness.json --json
```

When no path is given, `knolo freshness` reads configured sources from `knolo.config.json`.

When `--out` is inside the scanned source tree, a valid receipt already at that output path is excluded from the next scan. An existing source file is never overwritten through a path alias (including a hard link or, on Windows, different letter casing), and symbolic links anywhere in the output path are rejected. Non-regular output targets (such as directories or FIFOs) are refused too, so the CLI will not block writing to a named pipe.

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

## Programmatic API (`@knolo/core`)

- `extractFreshnessMetadataFromText(text)`
- `checkKnowledgeFreshnessEntriesV1(entries, options)`
- `checkKnowledgeImageFreshnessV5(bytes, options)`
- `verifyKnowledgeFreshnessReceiptV1(receipt, imageBytes?)`

A freshness receipt checks declared metadata against `--as-of`. It does not verify claim truth.
