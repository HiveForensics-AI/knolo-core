# Spreadsheet XML and Formula Injection Safety

## Hazard

XLSX workbooks and CSV exports combine two distinct failure modes: XML-layer abuse during parsing (`xl/sharedStrings.xml` XXE, huge sparse sheets declared via `<dimension ref="A1:XFD1048576"/>`, external workbook links in `xl/externalLinks/*.xml`) and spreadsheet formula injection when untrusted cell text starting with `=`, `+`, `-`, `@`, tab (`\t`), or carriage return (`\r`) is later opened in Excel, LibreOffice, or Google Sheets.

## Checklist

1. Parse XLSX worksheet XML in streaming mode using actual `<row>` and `<c>` elements rather than allocating dense arrays from the `<dimension ref="..."/>` header, and enforce hard caps on rows, columns, and total non-empty cells.
2. Disable DTD/entity resolution across every XML part inside the workbook (`[Content_Types].xml`, `xl/workbook.xml`, `xl/sharedStrings.xml`, `xl/worksheets/sheet*.xml`, `xl/styles.xml`, and `xl/comments*.xml`).
3. Ignore or reject `xl/externalLinks/*.xml`, embedded OLE objects (`xl/embeddings/*`), VBA macros (`xl/vbaProject.bin`), and `HYPERLINK` / DDE external formulas unless a workflow explicitly handles macro-free verification.
4. Distinguish OOXML cell types carefully: `t="s"` indexes into `sharedStrings.xml` (bounds-check the index), `t="inlineStr"` carries inline rich text, and `<f>` holds a formula expression alongside an optional cached `<v>` value that may be stale or attacker-chosen.
5. Flag or neutralize untrusted string cells intended for CSV/spreadsheet export when the value begins with `=`, `+`, `-`, `@`, `\t`, or `\r` (or ASCII whitespace followed by those characters), preventing `=CMD|...` and `=HYPERLINK(...)` execution on open.
6. Handle RFC 4180 CSV quoting strictly with bounded line/field sizes, rejecting embedded NUL bytes and enforcing consistent column counts when importing untrusted tables.
