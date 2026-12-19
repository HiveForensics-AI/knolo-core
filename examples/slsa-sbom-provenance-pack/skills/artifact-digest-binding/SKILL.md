---
name: artifact-digest-binding
description: Bind artifacts to SHA-256/SHA-512 digests, prevent TOCTOU swaps, handle OCI Image Index multi-platform manifests, and avoid digest encoding traps.
license: Apache-2.0
---

# Artifact Digest Binding & Multi-Platform Manifest Safety

## Threat Model & Scope

Provenance and SBOM attestations protect an artifact only if the exact bytes verified are the exact bytes deployed or executed. Mutable tags, multi-architecture container manifest indirection, weak hashes, and unnormalized digest encodings create gaps where an attacker swaps bytes after verification (TOCTOU) or substitutes an unverified platform image under a signed index.

## Verification Rules

1. **Strong cryptographic digests only**: Compute and verify SHA-256 (64 lowercase hex characters) or SHA-512 (128 lowercase hex characters) directly over the final immutable artifact byte stream. Reject attestations whose `subject[].digest` provides only MD5 or SHA-1, and reject empty `subject` arrays.
2. **Eliminate TOCTOU by digest-addressed fetch**: Never verify a mutable tag (`:latest`, `:v1.4.0`, or a moving release URL) and then fetch the tag a second time for deployment. Resolve the reference once to an immutable digest (`registry.example/app@sha256:<64-hex>`) or verify a read-only local content-addressed copy and execute strictly from that verified digest/bytes.
3. **OCI Image Index vs per-platform Manifest disambiguation**:
   - Distinguish the **OCI Image Index digest** (`application/vnd.oci.image.index.v1+json` / Docker Manifest List) from each **child platform Manifest digest** (`application/vnd.oci.image.manifest.v1+json`) and from **Config / Layer blob digests**.
   - When provenance binds to the multi-platform Index digest, resolve the child manifest for the target `os`/`architecture`/`variant` **from the verified Index JSON bytes** and confirm the pulled child manifest digest matches `manifests[].digest` inside that verified Index.
   - When provenance binds only to individual platform manifests, require every deployable platform digest in the release matrix to carry its own verified attestation; never assume one platform's signature covers sibling architectures.
4. **Canonical digest formatting and case normalization**:
   - in-toto `DigestSet` stores lowercase hex without an algorithm prefix (`{"sha256": "<64-lower-hex>"}`).
   - OCI references prefix the algorithm with a colon (`sha256:<64-lower-hex>`), while SRI uses base64 (`sha256-<base64>`).
   - Explicitly parse `(algorithm, encoding, value)`, validate exact byte length (32 bytes for SHA-256, 64 bytes for SHA-512), reject trailing whitespace or embedded newlines, and compare decoded raw bytes or canonical lowercase hex—never raw untrimmed strings.
5. **Exact subject-to-artifact mapping**: When a multi-artifact provenance lists multiple `subject[]` entries, verify that every deployed file's computed digest matches a specific entry in `subject[]` and that `subject[].name` (normalized relative path, no `..`) matches the expected release artifact role.

## Troubleshooting & Triage Procedure

1. Compute the local artifact digest and compare it directly against the attestation `subject[]` list:
   ```bash
   sha256sum release-artifact.tar.gz
   jq -r '.subject[] | "\(.digest.sha256 // .digest.sha512)  \(.name)"' statement.json
   ```
2. For container images, inspect whether the reference is an OCI Image Index or a single-platform manifest before checking attestations:
   ```bash
   crane manifest registry.example/app@sha256:<index-digest> | jq '{mediaType, manifests: [.manifests[]? | {digest, platform}]}'
   ```
3. If verification fails with `digest mismatch` on a multi-arch build, check whether the CI builder attested the child manifest digest (`linux/amd64`) while the deployment admission controller resolved the top-level Index digest (or vice versa). Align the signing target and verification target explicitly in policy.
4. If verification fails across operating systems for archive or text artifacts, inspect raw bytes for unexpected CRLF rewriting, gzip header timestamp differences, or uppercase hex strings exported by Windows utilities (`CertUtil` / `Get-FileHash` output uppercase hex by default).

## Anti-Patterns & Failure Signatures

- **Tag-based verify-then-deploy (TOCTOU)**: Running verification against `app:1.2.0` in CI and letting Kubernetes pull `app:1.2.0` without mutating the pod spec to `@sha256:...` allows registry tag re-pointing between check and pull.
- **Any-subject match pass**: Checking `subjects.some(s => s.digest.sha256 === expected)` across a batch without verifying every artifact in the deployment bundle leaves unattested binaries unguarded.
- **Platform descriptor confusion**: Attaching a malicious manifest with `platform.os=linux, architecture=amd64` into an unsigned index while referencing a signed `arm64` manifest tricks naive verifiers that check only one member.
- **Re-serialized JSON hashing**: Computing SHA-256 after parsing and pretty-printing a manifest changes whitespace and key ordering, breaking OCI content-addressable digest equality.

## License

Original Apache-2.0 guidance authored with zero private data or credentials.
