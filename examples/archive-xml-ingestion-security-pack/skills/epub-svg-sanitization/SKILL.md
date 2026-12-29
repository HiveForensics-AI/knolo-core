# EPUB, HTML, and SVG Active-Content Sanitization

## Hazard

EPUB chapters (XHTML), embedded SVG figures, and uploaded HTML documents are frequently rendered inside WebViews, previews, or downstream browser dashboards. Naive regex filtering misses namespace-qualified elements, CDATA sections, entity-encoded URI schemes (`&#106;avascript:`), SVG `<foreignObject>`, and inline event handler attributes (`onload`, `onerror`, `onfocus`), leading to stored XSS or local-file exfiltration inside desktop/Electron readers.

## Checklist

1. Separate text extraction from rendering: when building search indexes or RAG chunks, extract plain text via a proper tokenizer/parser and strip all scripts, styles, comments, and active markup rather than persisting raw HTML/SVG.
2. Never sanitize HTML or SVG with regular expressions. Use a strict allowlist HTML/SVG sanitizer built on a real parser, dropping `<script>`, `<iframe>`, `<object>`, `<embed>`, `<applet>`, `<base>`, `<meta http-equiv="refresh">`, `<svg><foreignObject>`, `<use xlink:href>`, and all `on*` event attributes.
3. Validate URI attributes (`href`, `src`, `xlink:href`, `action`, `formaction`) after HTML entity decoding, control-character stripping, and whitespace trimming; allow only explicit safe schemes (for example `https:`, `http:`, `mailto:`, or relative fragments). Reject `javascript:`, `vbscript:`, and active `data:` MIME types such as `data:text/html` or `data:image/svg+xml`.
4. Serve untrusted HTML or SVG previews from a sandboxed origin with `Content-Security-Policy: sandbox; default-src 'none'` and `X-Content-Type-Options: nosniff`, and force `Content-Disposition: attachment` for raw downloads.
5. For EPUB ingestion, resolve OPF manifest `href` items strictly inside the OPF directory using the same containment rules as archive extraction so relative references cannot traverse outside the container.
