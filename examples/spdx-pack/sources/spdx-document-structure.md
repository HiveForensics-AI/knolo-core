# SPDX document structure

An SPDX document is a machine-readable bill of materials. This note is an original
summary of the SPDX 3.0 document model and its JSON serialization, written for
readers who already produce or consume SBOMs.

## Identity

- `spdxVersion` (for example `SPDX-3.0`) and `dataLicense` (`CC0-1.0` for the
  document data itself).
- `SPDXID` for the document, for example `SPDXRef-DOCUMENT`.
- `name` and `documentNamespace`, a unique URI. Two documents with the same
  namespace are supposed to describe the same thing.
- `creationInfo`: `created` timestamp, `creators` (`Tool:`, `Organization:`,
  `Person:`), and `licenseListVersion`.

## Elements

SPDX 3.0 organizes content as elements with a type: `Package`, `File`, `Snippet`,
`Relationship`, `Annotation`, `License`, `Security` and others. Each has an
`SPDXID` (`SPDXRef-...`) unique in the document.

## Packages

- `name`, `versionInfo`, `supplier`, `originator`, `downloadLocation`,
  `packageFileName`.
- `licenseConcluded` (the analyzer's conclusion) and `licenseDeclared` (what the
  package says).
- `copyrightText`, `checksums` (`SHA1`, `SHA256`, ...), `externalRefs`
  (`purl`, `cpe23Type`).

## Files and snippets

- File: `fileName`, `checksums`, `licenseConcluded`, `licenseInfoInFiles`,
  `copyrightText`, `fileTypes`.
- Snippet: a byte range in a file with its own license info.

## Relationships

`Relationship: A DEPENDS_ON B`, `CONTAINS`, `GENERATED_FROM`, `DESCRIBES`,
`DISTRIBUTED_BY`, ... The document usually has `SPDXRef-DOCUMENT DESCRIBES
SPDXRef-Package`. Relationships are how the graph is expressed; a flat list of
packages without them is not a usable SBOM.

## License info

`licenseInfoFromFiles` / `licenseInfoInFiles` is per-element evidence;
`licenseConcluded` is a judgment and `licenseDeclared` is the upstream claim.
`hasExtractedLicensingInfo` carries `LicenseRef-` definitions with the actual text.
