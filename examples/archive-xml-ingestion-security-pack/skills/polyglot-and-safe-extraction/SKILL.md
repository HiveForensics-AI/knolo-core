# Polyglot Detection and Safe Temp Extraction

## Hazard

Relying solely on file extensions or permissive container parsers allows polyglot files—valid simultaneously as a GIF/PDF and a ZIP archive—to bypass upload filters, execute in unexpected viewers, or trick scanners and extractors into reading different content ("parser differentials"). Insecure temporary extraction directories also create race conditions (TOCTOU) and leave partial untrusted files behind on errors.

## Checklist

1. Validate container magic bytes from offset `0` instead of trusting filename extensions or client `Content-Type` headers: standard ZIP local headers begin with `50 4B 03 04` (empty archive `50 4B 05 06`). Reject files where an unexpected header precedes the ZIP magic or where trailing/prepended bytes indicate a polyglot mismatch.
2. Verify format-specific invariants before parsing document bodies: OOXML archives (DOCX/XLSX/PPTX) must contain `[Content_Types].xml` and expected relationship targets; EPUB containers must carry an uncompressed `mimetype` entry containing exactly `application/epub+zip` with no extra fields at offset 30.
3. Extract into a fresh private temporary directory created via `mkdtemp` with restrictive permissions (`0o700`), never a predictable shared path under `/tmp`.
4. Only materialize regular files after validating path containment, entry type, and byte budgets. Skip or fail closed on symlinks, hardlinks, FIFOs, and setuid/setgid mode bits.
5. Guarantee temporary directory cleanup in a `finally` block (including on timeouts, parse errors, and limit violations), and move verified artifacts into their final destination atomically only after every validation step succeeds.
6. Never use untrusted archive entry names directly as database keys, shell arguments, or log format strings; sanitize control characters before logging and pass paths strictly via argv arrays.
