# `@knolo/case-timeline`

Working name: Knolo Case Timeline.

This prototype is a local tool for investigators and lawyers who receive a
stack of bank-statement PDFs. It extracts transactions into one timeline.
Each entry cites the source file digest, page, line, and character offsets.
A third party can verify the export offline.

**Integrity, not truth.** A Knolo receipt proves that the bytes and the plan
match. It does not prove that a statement line is true, that a payment was
authorized, or that a legal claim is established. The tool is designed to
support evidence work. It is not a claim of admissibility.

`@knolo/case-timeline@0.1.0` is not published. It depends on `@knolo/core`
`^6.2.3`, `@knolo/ingest-pdf` `^0.1.0`, and `@knolo/evidence-gate` `^0.1.3`.
The license is Apache-2.0. Engines ask for Node.js 20 or newer. The pipeline
makes no cloud calls.

## Install

From a checkout of this repository:

```bash
npm install
npm run build --workspace @knolo/case-timeline
```

## Quick start

```bash
node packages/case-timeline/bin/knolo-case-timeline.mjs demo --out ./case-timeline-demo
node packages/case-timeline/bin/knolo-case-timeline.mjs verify --export ./case-timeline-demo
```

`demo` writes synthetic Riverbend, Northstar, and gapped Riverbend PDFs, builds
the cited timeline, and verifies the export. The fixtures use fictional names
and accounts.

## CLI

```text
knolo-case-timeline demo [--out <dir>]
knolo-case-timeline run --out <dir> <statement.pdf> [...]
knolo-case-timeline verify --export <dir>
```

| Command  | Result                                                                 |
| -------- | ---------------------------------------------------------------------- |
| `demo`   | Write synthetic fixtures, build the export, verify it, print gaps      |
| `run`    | Ingest the given PDFs, write `knowledge.v5` and `timeline-export.json` |
| `verify` | Recheck `timeline-export.json` offline and fail closed on a mismatch   |

`run` and `demo` use the built-in Riverbend and Northstar parsers. Custom
layout parsers and OCR adapters are programmatic options.

## Pipeline

1. `@knolo/ingest-pdf` reads text-layer PDFs and emits locators
2. Layout parsers turn source records into transaction records
3. Records are packed as V5 `chunk` objects. V5 kinds stay
   `source | chunk | claims | agents | metadata`
4. EQL `FROM chunk WHERE meta.recordtype = "transaction" ORDER BY meta.timelinekey`
   builds a deterministic timeline. EQL lowercases `meta` field names
5. `@knolo/evidence-gate` requires each transaction to cite its page span
6. Generic gap flags cover missing declared pages, balance discontinuities,
   missing evidence, and pages that still need OCR
7. The export includes the image, cited timeline, query receipt, evidence
   certificate, and a manifest root

## Transaction record

```ts
type CaseTransactionV1 = {
  version: 1;
  date: string; // YYYY-MM-DD
  amountCents: number; // positive integer
  direction: 'debit' | 'credit';
  payee: string;
  account: string;
  balanceCents: number | null;
  locator: PdfSourceLocatorV1;
  locatorString: string;
  sourceLine: string;
  amountText: string; // amount as printed on the statement line
};
```

The locator format is documented in
[`@knolo/ingest-pdf`](../ingest-pdf/README.md). A cited timeline entry adds
`objectId`, `pageObjectId`, and `timelineKey`.

`timelineKey` is
`date|fileSha256Prefix|page|lineStart`, with page and line zero-padded so
EQL can order one scalar field.

## Layout parsers

Built-in parsers recognize:

- Riverbend Community Bank: `Account:`, `MM/DD/YYYY`, signed amount, balance
- Northstar Credit Union: `Member account`, `YYYY-MM-DD`, `W` or `D`, amount,
  payee, balance

A custom parser implements `StatementLayoutParserV1`:

```ts
import {
  parseStatement,
  statementPageLabels,
  type StatementLayoutParserV1,
} from '@knolo/case-timeline';

const harborParser: StatementLayoutParserV1 = {
  id: 'harbor',
  matches(records) {
    return records.some((record) => /HARBOR SAVINGS BANK/i.test(record.text));
  },
  parse(ingest) {
    // Return fileSha256, layout, account, pageCount, labels, transactions.
    return {
      fileSha256: ingest.fileSha256,
      layout: 'harbor',
      account: 'HS-1001',
      pageCount: ingest.pageCount,
      labels: statementPageLabels(ingest),
      transactions: [],
    };
  },
};

parseStatement(ingest, { parsers: [harborParser] });
```

Custom parsers run before the built-in parsers. See
[`examples/case-timeline/custom-layout.mjs`](../../examples/case-timeline/custom-layout.mjs).

## OCR

`buildCaseTimeline(pdfs, { ocr })` forwards the adapter to `ingestPdf`. A page
with no text layer and no adapter is flagged `needs-ocr`. See
[`examples/case-timeline/ocr-adapter.mjs`](../../examples/case-timeline/ocr-adapter.mjs).

## Gap flags

| Code                    | Meaning                                                                                 |
| ----------------------- | --------------------------------------------------------------------------------------- |
| `missing-page`          | A `Page N of M` label declares a page that is absent                                    |
| `balance-discontinuity` | Previous balance plus the signed amount does not equal the next balance                 |
| `missing-evidence`      | A transaction has no locator, cites a missing page, or Evidence Gate did not support it |
| `needs-ocr`             | A page has no text layer and OCR was not applied                                        |

These checks are generic. They do not score elder-abuse patterns.

## Export bundle and verification manifest

`exportCaseTimeline` writes `knolo-case-timeline-export-v1`:

| Field                         | Role                                                          |
| ----------------------------- | ------------------------------------------------------------- |
| `version`                     | `knolo-case-timeline-export-v1`                               |
| `caveat`                      | Integrity-not-truth statement                                 |
| `imageByteSha256`             | Digest of the packed V5 image bytes                           |
| `imageBase64`                 | The V5 Knowledge Image                                        |
| `stateRoot`                   | Image state root                                              |
| `query`                       | EQL query result, including `planRoot` and `resultRoot`       |
| `timeline`                    | Cited entries in query order                                  |
| `gaps`                        | Gap flags                                                     |
| `evidenceClaims` / `evidence` | Evidence Gate request claims and certificate                  |
| `pages`                       | Reconstructed page text keyed by file digest and page         |
| `sources`                     | File digest and page count                                    |
| `manifestRoot`                | `digestDomain('case-timeline-manifest', canonicalCbor(body))` |

The CLI also writes `knowledge.v5` beside `timeline-export.json`.

`verifyCaseTimelineExport` recomputes the manifest root, remounts the image,
replays the query, checks that each cited page line contains the printed
amount, and replays the Evidence Gate certificate. Changing an amount in the
exported timeline changes the body, so the manifest root no longer matches.

The query result is a Knolo query receipt: it proves the image, plan, and
ordered hits match. It does not prove the statement is true.

## Programmatic API

```ts
import {
  buildCaseTimeline,
  exportCaseTimeline,
  verifyCaseTimelineExport,
} from '@knolo/case-timeline';
import { riverbendJanuaryPdf } from '@knolo/case-timeline';

const build = await buildCaseTimeline([riverbendJanuaryPdf()]);
const exported = exportCaseTimeline(build);
verifyCaseTimelineExport(exported);
```

| Export                                            | Role                                        |
| ------------------------------------------------- | ------------------------------------------- |
| `buildCaseTimeline(pdfs, options?)`               | Ingest, parse, pack, query, gate, flag gaps |
| `parseStatement(ingest, options?)`                | Parse one ingest result                     |
| `detectGaps(statements, ingests)`                 | Generic gap flags                           |
| `packCaseImage` / `queryTimeline`                 | V5 image and EQL timeline query             |
| `exportCaseTimeline` / `verifyCaseTimelineExport` | Offline export and verify                   |
| `syntheticFixtures` and the `*Pdf` helpers        | Fictional statement fixtures                |

## Limitations

- Prototype layouts: Riverbend Community Bank and Northstar Credit Union,
  unless the host supplies another parser
- Text-layer PDFs; OCR only through an optional ingest adapter
- Gap checks are generic arithmetic and page-label checks
- Verification checks integrity of the export, image, query, citations, and
  evidence certificate
- No paid or case-specific pattern scoring

Walkthrough: [Build a cited case timeline from bank statements](../../docs/guides/case-timeline.md).
Examples: [`examples/case-timeline`](../../examples/case-timeline/README.md).
