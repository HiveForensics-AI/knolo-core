# Reading an SPDX document without fooling yourself

An SBOM is evidence, not a guarantee. This note collects the mistakes that make an
SPDX document look better than it is.

## Declared is not concluded

`licenseDeclared` is what the upstream package claims; `licenseConcluded` is the
analyzer's judgment; `licenseInfoInFiles` is what was actually found in the files.
A policy engine that reads only `licenseDeclared` trusts the vendor. Compare all
three and flag disagreement.

## NOASSERTION is not NONE and neither is a license

- `NOASSERTION`: no claim. Treat as unknown, not as permissive.
- `NONE`: known to have no license. That is a redistribution problem, not permission.
- A missing field is also unknown; do not default it to MIT or to allow.

## Expression parsing

- Operator precedence and parentheses: parse with a real SPDX expression parser.
  Substring checks (`s.includes('GPL')`) misclassify `LGPL-2.1-only` and
  `GPL-2.0-only WITH Classpath-exception-2.0`.
- Case: ids and operators are case-sensitive in canonical form.
- `+` / `-or-later`: means the recipient may choose a later version. A policy that
  forbids GPL may need to treat it as GPL.
- `WITH` exceptions change the obligations; do not drop them.
- `LicenseRef-` ids are document-local: resolve them through the document's
  `hasExtractedLicensingInfo`, never guess from the name.

## Completeness and trust

- A document with no `DESCRIBES` relationship or no packages is empty, not clean.
- `documentNamespace` should be unique; a reused namespace means the two documents
  are conflated.
- Checksums let you bind a package entry to bytes. Without them, name+version is
  spoofable.
- The producer is named in `creationInfo.creators`; decide whether you trust them.
- SBOMs can be incomplete: a clean policy check on an incomplete SBOM is not a clean
  bill of materials.

## Versioning

SPDX 2.x and 3.0 differ in shape (3.0 is element/relationship based). A reader must
check `spdxVersion` and dispatch, not assume a 2.x JSON layout.
