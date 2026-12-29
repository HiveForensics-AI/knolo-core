# XML External Entities (XXE) and Entity Expansion

## Hazard

Document containers such as DOCX (`word/document.xml`), XLSX (`xl/sharedStrings.xml`), EPUB (`META-INF/container.xml`, `*.opf`, `*.ncx`), SVG, and SOAP/XML payloads rely on XML parsers. If a parser processes `<!DOCTYPE>`, `<!ENTITY>`, or external DTD/schema references, an attacker can read local files (`file:///etc/passwd`), trigger SSRF to internal endpoints (`http://169.254.169.254/...`), or exhaust memory with quadratic or exponential entity expansion ("Billion Laughs").

## Checklist

1. Disable DTD processing completely whenever the format does not require custom DTDs (`http://apache.org/xml/features/disallow-doctype-decl = true` in Java XML parsers, `defusedxml` in Python, `resolveExternals: false` / entity expansion disabled in .NET and Node parsers).
2. Explicitly disable `external-general-entities`, `external-parameter-entities`, and `load-external-dtd` as defense in depth even when DTD rejection is enabled.
3. Block network resolution inside XML parsing: reject or ignore `xsi:schemaLocation`, `xsi:noNamespaceSchemaLocation`, `xml-stylesheet` processing instructions, XInclude (`xi:include`), and XSLT `document()` calls targeting external URIs.
4. Preflight raw XML bytes before parsing to reject `<!DOCTYPE`, `<!ENTITY`, and unexpected processing instructions, and cap raw XML byte size, nesting depth, attribute count, and total node count.
5. Watch for alternate encodings (UTF-16LE/BE, UTF-32, ISO-8859-1, BOM-prefixed buffers) that can hide `<!DOCTYPE` or `<!ENTITY` declarations from naive ASCII substring checks; decode using the declared/BOM encoding before inspecting.
6. Test ingestion pipelines explicitly with harmless synthetic fixtures containing a `<!DOCTYPE>` declaration, a `SYSTEM` entity URI, and nested entity definitions, asserting fail-closed rejection with zero outbound network requests.
