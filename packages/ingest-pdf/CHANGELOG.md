# Changelog

## 0.1.0

- Read local text-layer PDFs and emit source records with file, page, line,
  and UTF-8 character locators.
- Keep OCR optional through `PdfOcrAdapterV1`.
- Document that a locator proves where bytes were read, not that a line is
  true.
