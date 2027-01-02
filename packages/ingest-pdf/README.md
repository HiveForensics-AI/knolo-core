# `@knolo/ingest-pdf`

`@knolo/ingest-pdf` reads a local PDF and emits source records with locators.
It stays outside `@knolo/core`. The prototype reads a text layer first.
OCR is optional: pass an adapter when a page has no extractable text.
This package does not call a network service.

Each record cites:

- file SHA-256
- page number
- `lineStart` / `lineEnd`
- UTF-8 `charStart` / `charEnd` offsets in the reconstructed page text

The locator string is a CEG-compatible `locator` value, for example
`pdf:sha256:<hex>:page:1:lines:4-4:chars:120-168`. The span also carries
V4-style `lineStart` / `lineEnd`.

```ts
import { ingestPdf } from '@knolo/ingest-pdf';

const result = await ingestPdf(pdfBytes);
```

```bash
knolo-ingest-pdf extract ./statement.pdf
```

A locator proves where bytes were read. It does not prove that a statement
line is true.

## Limits

- Text-layer PDFs with uncompressed or FlateDecode content streams
- Literal and hex strings, `Tj` / `TJ` / `'` / `"`
- No bundled OCR engine
- Encrypted PDFs, unusual encodings, and scanned pages without an adapter
  are out of scope for this prototype
