# Wareki (Japanese era calendar) Knowledge Pack

Lane 3 example for [knolo-core #294](https://github.com/HiveForensics-AI/knolo-core/issues/294).
The original notes and code are distributed under the [Apache License 2.0](LICENSE).

This pack gives agents three notes and a strict converter for Japanese era
dates (wareki, 和暦) from 1873-01-01, when Japan adopted the Gregorian calendar.
The converter assigns the transition date to the new era, accepts year-one
forms such as 令和元年 and R1.05.01, and handles full-width digits and ㋿.
It assumes Reiwa continues for future dates through the four-digit ISO year 9999.

- Search `eraboundary` for modern era boundaries and historical gazette dates.
- Search `gannenoverlap` for 元年 formatting and inputs such as 平成31年5月1日.
- Search `inputpitfall` for input normalization and the calendar range.

## Pin

- Image SHA-256 `442c9bd8d794709ab5914edebf7b32008e8aff276405736b8a51d74081d1ab57`
- Image stateRoot `sha256-0962de62f2a0453308a07eb77e599bfb075206e5075acf243733375f65eb03a1`
- Receipt principal `box:reader` from the default knolo-box policy.

The shipped image is [stored as Base64](evidence/skills.v5.base64).
`npm run check` decodes this image in a temporary directory and compares
the CLI output with [the saved results](evidence/verification.json).
`npm run replay` rebuilds it from `skills/` and compares its SHA-256 and
stateRoot with [the pin](evidence/pin.json). Both commands leave the
shipped evidence unchanged.

## Run

Run from this directory with Node 20 or newer. The lockfile pins
`@knolo/cli@6.2.11`, `@knolo/box@0.1.2`, and `@knolo/mcp@0.2.4`.
On Windows, use `npm.cmd` in PowerShell if execution policy blocks `npm.ps1`.

```bash
npm ci --no-audit --no-fund
npm test
npm run check
npm run replay
```

`npm test` runs eight converter tests, including daily round-trips from 1873
through 2030 and tests for three- and four-digit Reiwa years.
`npm run check` verifies and cites the three shipped receipts and confirms
that verification rejects a changed image byte.

After dependency installation, `npm run replay` runs locally. It builds and
exports the skills image with knolo-box, verifies and mounts it by digest,
and calls `knolo_search`, `knolo_get`, `knolo_verify`, and `knolo_status` over
MCP stdio. It exports fresh receipts with `--redact`, verifies them and checks
their citations in a temporary directory. Each rebuild issues new receipt IDs
and citation bundle hashes.

## Verification output

The full verify and cite output covers all three receipts. The excerpts below
come from the `eraboundary` search. [Full output](evidence/verification.json)

`knolo receipt verify` excerpt

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "byteSha256": "442c9bd8d794709ab5914edebf7b32008e8aff276405736b8a51d74081d1ab57",
  "stateRoot": "sha256-0962de62f2a0453308a07eb77e599bfb075206e5075acf243733375f65eb03a1",
  "principal": "box:reader",
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

`knolo receipt cite` excerpt

```json
{
  "version": "knolo-verified-answer-v1",
  "bundleSha256": "sha256-9f5f7f9edf48665b2bd846129cf06bb009204ec2c3684227e3c2d5583006616d"
}
```

A receipt checks the integrity of the pinned image and replays the search
and its authorization. The converter tests exercise the date rules.

See the upstream [pack-share guide](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md)
and [receipt-bundle guide](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md).

## Files

- `skills/` - the three notes (the pack source)
- `wareki.mjs`, `wareki.test.mjs` - strict converter and tests
- `replay.mjs` - build/mount/query/receipt pipeline
- `evidence/` - image, policy, pin, redacted receipts, MCP session excerpt, verify/cite output
