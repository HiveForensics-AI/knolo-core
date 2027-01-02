# Build a cited case timeline from bank statements

This guide walks through the local Knolo Case Timeline prototype. It reads
synthetic bank-statement PDFs, extracts every transaction into one timeline,
and cites the source file digest, page, line, and character offsets. A third
party can verify the export offline.

A Knolo receipt proves integrity: the bytes and the plan match. It does not
prove that a statement line is true. The tool is designed to support evidence
work. It is not a claim of admissibility.

The packages are `@knolo/ingest-pdf` and `@knolo/case-timeline`. Neither
package is published in this batch. Both run locally and make no cloud calls.

## Build the packages

From the repository root:

```bash
npm install
npm run build --workspace @knolo/case-timeline
```

That build also builds `@knolo/core`, `@knolo/ingest-pdf`, and
`@knolo/evidence-gate`.

## Run the synthetic demo

```bash
node packages/case-timeline/bin/knolo-case-timeline.mjs demo --out ./case-timeline-demo
```

`demo` writes three fictional fixtures:

- `riverbend-january.pdf` — Riverbend Community Bank layout, two pages
- `northstar-january.pdf` — Northstar Credit Union layout, one page
- `riverbend-gapped.pdf` — a Riverbend statement that declares page 2 of 3
  and then jumps the running balance

The command writes `knowledge.v5` and `timeline-export.json`, then verifies
the export. The printed JSON includes the gap flags for the gapped fixture.

## Read the cited timeline

Each timeline row carries:

- date, direction, amount, payee, and account
- `locator.fileSha256`, `locator.page`, `locator.lineStart`, `locator.lineEnd`
- `locator.charStart` and `locator.charEnd` in the reconstructed page text
- `locatorString`, a CEG-compatible locator such as
  `pdf:sha256:<hex>:page:1:lines:8-8:chars:236-303`

The timeline order comes from EQL:

```text
FROM chunk WHERE meta.recordtype = "transaction" ORDER BY meta.timelinekey ASC
```

EQL lowercases `meta` field names, so the packed objects store `recordtype`
and `timelinekey`.

To follow one citation, open the matching fixture page text and read the
cited line. The line must contain the printed amount and the payee. The
programmatic example does that check in
[`examples/case-timeline/programmatic.mjs`](../../examples/case-timeline/programmatic.mjs).

## Verify, then tamper

```bash
node packages/case-timeline/bin/knolo-case-timeline.mjs verify --export ./case-timeline-demo
```

Verify remounts the image, replays the query, checks each citation against
the exported page text, and replays the Evidence Gate certificate. It also
recomputes `manifestRoot`.

If one `amountCents` value in `timeline-export.json` changes, verify fails
with `Case timeline manifest root mismatch.` That failure means the export
bytes no longer match the manifest. It does not decide whether the original
statement was true.

## Gaps

The prototype flags:

- `missing-page` when a `Page N of M` label declares a page that is absent
- `balance-discontinuity` when the running balance does not follow the signed
  amount
- `missing-evidence` when a transaction has no usable citation
- `needs-ocr` when a page has no text layer and no OCR adapter ran

These flags are generic. They do not score case-specific patterns.

## Ingest one PDF

```bash
node packages/ingest-pdf/bin/knolo-ingest-pdf.mjs extract ./case-timeline-demo/fixtures/riverbend-january.pdf
```

Each record includes the locator object, the locator string, and a V4-style
span with `lineStart` and `lineEnd`.

## Extend the prototype

- Add a layout parser with `parseStatement(ingest, { parsers })`. Custom
  parsers run first. See
  [`examples/case-timeline/custom-layout.mjs`](../../examples/case-timeline/custom-layout.mjs).
- Plug in OCR with `ingestPdf(bytes, { ocr })` or
  `buildCaseTimeline(pdfs, { ocr })`. See
  [`examples/case-timeline/ocr-adapter.mjs`](../../examples/case-timeline/ocr-adapter.mjs).

## Limits

The prototype reads text-layer PDFs and two built-in layouts. It does not
bundle an OCR engine, handle encrypted PDFs, or claim that a verified export
is admissible evidence.

Package references:
[`@knolo/ingest-pdf`](../../packages/ingest-pdf/README.md) and
[`@knolo/case-timeline`](../../packages/case-timeline/README.md).
