# `@knolo/ingest-pdf`

`@knolo/ingest-pdf` reads a local PDF and emits source records with locators.
It stays outside `@knolo/core`. The prototype reads a text layer first. OCR is
optional: pass an adapter when a page has no extractable text. This package
does not call a network service.

A locator proves where bytes were read. It does not prove that a statement
line is true. The package is designed to support evidence work. It is not a
claim of admissibility.

`@knolo/ingest-pdf@0.1.0` is not published. The license is Apache-2.0. Engines
ask for Node.js 20 or newer.

## Install

From a checkout of this repository:

```bash
npm install
npm run build --workspace @knolo/ingest-pdf
```

After a later publish, the package name is `@knolo/ingest-pdf`.

## Quick start

```ts
import { ingestPdf } from '@knolo/ingest-pdf';

const result = await ingestPdf(pdfBytes);
for (const record of result.records) {
  console.log(record.locatorString, record.text);
}
```

```bash
node packages/ingest-pdf/bin/knolo-ingest-pdf.mjs extract ./statement.pdf
```

## CLI

```text
knolo-ingest-pdf extract <file.pdf>
```

`extract` reads one local PDF and prints a `PdfIngestResultV1` JSON object.
Pages with no text layer stay marked `needsOcr`. The CLI does not load an OCR
adapter. Pass an adapter through the programmatic API.

## Programmatic API

| Export                                         | Role                                        |
| ---------------------------------------------- | ------------------------------------------- |
| `ingestPdf(bytes, options?)`                   | Hash the file, extract pages, emit records  |
| `extractPdfPages(bytes)`                       | Page lines and reconstructed page text      |
| `citePdfLocator(pageText, charStart, charEnd)` | Slice cited UTF-8 bytes                     |
| `formatLocatorString(locator)`                 | Build the CEG-compatible locator string     |
| `parseLocatorString(value)`                    | Parse that locator string                   |
| `sha256Hex(bytes)`                             | Lowercase file digest                       |
| `writeSimplePdf(pages)`                        | Write a classic text-layer PDF for fixtures |

### Types

```ts
type PdfSourceLocatorV1 = {
  fileSha256: string; // 64 lowercase hex characters
  page: number; // 1-based
  lineStart: number; // 1-based
  lineEnd: number;
  charStart: number; // UTF-8 byte offset in the page text
  charEnd: number;
};

type PdfSourceRecordV1 = {
  text: string;
  locator: PdfSourceLocatorV1;
  locatorString: string;
  span: {
    start: number;
    end: number;
    lineStart: number;
    lineEnd: number;
  };
};

type PdfIngestResultV1 = {
  fileSha256: string;
  byteLength: number;
  pageCount: number;
  pages: Array<{
    page: number;
    text: string;
    lines: string[];
    needsOcr: boolean;
    ocrApplied: boolean;
  }>;
  records: PdfSourceRecordV1[];
};
```

`span.lineStart` / `span.lineEnd` reuse the V4 block span fields. `start` and
`end` are the same UTF-8 offsets as `charStart` and `charEnd`.

## Locator format

The locator string is a CEG-compatible `locator` value:

```text
pdf:sha256:<64-hex>:page:<n>:lines:<start>-<end>:chars:<start>-<end>
```

Example:

```text
pdf:sha256:1c2c004318bde9245dcadff5b6eb5d1af943c4a7eb82b17f96c793066425527d:page:1:lines:8-8:chars:236-303
```

Page text is the page lines joined with `\n`. Character offsets count UTF-8
bytes in that reconstructed text, not PDF content-stream bytes. Line numbers
are 1-based within the page.

## OCR adapter

No OCR engine is bundled. When a page has no extractable text and `options.ocr`
is set, `ingestPdf` calls the adapter and rebuilds that page from the returned
lines or text.

```ts
import { ingestPdf, type PdfOcrAdapterV1 } from '@knolo/ingest-pdf';

const ocr: PdfOcrAdapterV1 = {
  recognizePage({ fileSha256, page, pdfBytes }) {
    // Host-owned OCR. Return { lines } or { text }.
    return { lines: ['OCR LINE'] };
  },
};

const result = await ingestPdf(pdfBytes, { ocr });
```

`recognizePage` receives the file digest, the 1-based page number, and the
original PDF bytes. It may return a promise. A page filled this way has
`ocrApplied: true` and `needsOcr: false`. Without an adapter, an empty page
keeps `needsOcr: true` and emits no records.

See [`examples/case-timeline/ocr-adapter.mjs`](../../examples/case-timeline/ocr-adapter.mjs).

## Limitations

- Text-layer PDFs with uncompressed or FlateDecode content streams
- Literal and hex strings, `Tj` / `TJ` / `'` / `"`
- No bundled OCR engine
- Encrypted PDFs, unusual encodings, and scanned pages without an adapter
  are out of scope for this prototype
- The reader reconstructs reading order from simple text operators. It does
  not recover complex multi-column layouts

See also [`@knolo/case-timeline`](../case-timeline/README.md) and
[Build a cited case timeline from bank statements](../../docs/guides/case-timeline.md).
