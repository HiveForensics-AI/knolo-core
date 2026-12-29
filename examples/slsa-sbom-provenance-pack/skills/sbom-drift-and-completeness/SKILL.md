---
name: sbom-drift-and-completeness
description: Audit CycloneDX and SPDX SBOM completeness, PURL normalization, lockfile-vs-artifact transitive drift, phantom dependencies, and undeclared vendored code.
license: Apache-2.0
---

# SBOM Drift & Completeness Auditing

## Threat Model & Scope

An incomplete or stale Software Bill of Materials (SBOM) creates blind spots during vulnerability response and license compliance audits. Teams frequently generate an SBOM from source manifests before compilation, missing transitive packages resolved during build, phantom dependencies injected by install scripts, statically linked native libraries, or copy-pasted vendored code.

## Verification Rules

1. **Structural completeness (CycloneDX, SPDX 2.3, and SPDX 3.0)**:
   - **CycloneDX 1.5/1.6**: Require `bomFormat: "CycloneDX"`, a non-empty `metadata.component` describing the root built artifact, full `components[]` (including transitive libraries), a connected `dependencies[]` graph rooted at `metadata.component.bom-ref`, component cryptographic `hashes` (`SHA-256` or `SHA-512`), and SPDX license expressions.
   - **SPDX 2.3 JSON**: Require `spdxVersion` (for example `"SPDX-2.3"`), a `documentDescribes` entry or `DESCRIBES` relationship pointing to the primary package, complete `packages[]` with `downloadLocation` and `checksums`, and explicit `DEPENDS_ON` / `CONTAINS` entries inside `relationships[]`.
   - **SPDX 3.0 JSON-LD**: Validate the element-based JSON-LD graph (`@context` and `@graph`) separately from SPDX 2.3—require `CreationInfo.specVersion` (for example `"3.0.1"`), typed elements (`SpdxDocument`, `software_Package`) with `verifiedUsing` integrity hashes, and explicit `Relationship` elements (`relationshipType` such as `describes`, `dependsOn`, and `contains`). Never query SPDX 3.0 documents with SPDX 2.3 `packages[]` or `spdxVersion` JSON paths.
   - Reject flat "top-level only" SBOMs that omit transitive dependency edges or package versions.
2. **PURL canonicalization and matching**:
   - Validate every component's Package URL (`pkg:<type>/<namespace>/<name>@<version>?qualifiers#subpath`) against the PURL specification.
   - Apply ecosystem-specific normalization before diffing: lowercase `pypi` names and fold `_` and `.` to `-`; preserve percent-encoding (`%40scope`) for scoped `npm` packages; preserve case sensitivity for `golang` module paths; require pinned exact versions (reject floating ranges like `^1.2.0` inside an SBOM).
3. **Lockfile vs built-artifact drift detection**:
   - Compare the resolved production dependency graph from source lockfiles (`package-lock.json`, `Cargo.lock`, `poetry.lock`) against a second inventory extracted from the **actual built output** (OCI image layers, Rust `cargo-auditable` sections, or packaged `node_modules`).
   - For Go modules, do **not** treat `go.sum` as a resolved dependency graph: `go.sum` is a cryptographic checksum database that retains historical and test-only module hashes. Derive the actual resolved module graph from `go.mod` + `go list -m all` (and verify the compiled binary's embedded build info via `go version -m`), using `go.sum` strictly to validate module digests.
   - Separate `dev`/`test` build-only dependencies from runtime components so drift alerts surface real runtime additions or unexpected version substitutions.
   - Flag any package present in the built artifact but absent from the resolved source graph (phantom dependency) or present with a different digest/version.
4. **Undeclared vendored and static code detection**:
   - Inspect `vendor/`, `third_party/`, git submodules, Go `replace` directives targeting local folders, and C/C++ static libraries (`*.a`) linked into binaries. Each must appear as a declared component with provenance or license metadata.
   - Audit build lifecycle hooks (`postinstall`, `build.rs`, `Makefile` downloads) that fetch prebuilt native binaries outside the package manager lockfile.
5. **Cryptographic binding of SBOM to artifact**: Require the SBOM to be wrapped as a signed in-toto attestation (`https://cyclonedx.org/bom` or `https://spdx.dev/Document`) whose `subject[].digest` matches the exact built artifact digest. Reject detached, unsigned SBOM files unless their SHA-256 is recorded inside a verified release manifest.

## Troubleshooting & Triage Procedure

1. Verify structural graph completeness on a CycloneDX JSON document:
   ```bash
   jq '{
     format: .bomFormat,
     specVersion: .specVersion,
     rootRef: .metadata.component["bom-ref"],
     componentCount: (.components | length),
     dependencyNodes: (.dependencies | length),
     missingPurl: [.components[] | select((.purl // "") == "") | .name],
     missingHash: [.components[] | select((.hashes // [] | length) == 0) | .name]
   }' bom.cdx.json
   ```
2. Extract normalized PURL sets from both the lockfile-derived SBOM and the post-build artifact scan, then diff them:
   ```bash
   jq -r '.components[].purl // empty' sbom-source.cdx.json | sort -u > source.purls
   jq -r '.components[].purl // empty' sbom-artifact.cdx.json | sort -u > artifact.purls
   diff -u source.purls artifact.purls
   ```
3. For Go and Rust release binaries, cross-check embedded dependency metadata (`go version -m ./app` or `rust-audit-info ./app`) against `bom.cdx.json` to detect stripped or unrecorded transitive crates/modules.
4. When a component shows up in `artifact.purls` only, inspect build logs for dynamic network fetches, `npm` optional dependencies, or OS base-image packages introduced by the final container stage.

## Anti-Patterns & Failure Signatures

- **Source-only SBOM generation**: Generating an SBOM exclusively from `package.json` or `requirements.txt` before dependency resolution misses transitive packages and build-stage binary downloads.
- **Unconnected `dependencies[]` graph**: Listing 400 components with zero dependency edges makes reachability triage impossible when a transitive CVE drops.
- **Floating or missing versions in PURLs**: Entries like `pkg:npm/express` without `@version` or with unnormalized `pypi` underscores break automated vulnerability matching.
- **Ignoring vendored C/C++ or copied libraries**: Bundling `zlib`, `openssl`, or copied utility files under `third_party/` without SBOM entries hides critical CVEs during fleet scans.

## License

Original Apache-2.0 guidance authored with zero private data or credentials.
