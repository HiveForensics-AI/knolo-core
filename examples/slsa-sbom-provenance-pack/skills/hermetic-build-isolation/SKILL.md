---
name: hermetic-build-isolation
description: Verify SLSA v1.0 Build Level 3 isolation and non-falsifiable provenance, plus beyond-L3 hermetic offline builds, digest pinning, and deterministic reproducibility hardening.
license: Apache-2.0
---

# Hermetic Build Isolation & Reproducibility Checks

## Threat Model & Scope

SLSA v1.0 Build Level 3 specifically requires two platform guarantees: isolated builds (preventing concurrent or prior builds from tampering with the build environment) and platform-generated, non-falsifiable provenance. Hermetic offline execution and bit-for-bit reproducible builds are **not** mandated by the SLSA v1.0 Build L3 specification itself, but serve as high-assurance defense-in-depth hardening controls that block unpinned network fetches during compilation and allow independent third-party rebuild verification.

## Verification Rules

1. **SLSA v1.0 Build L3 core requirements (isolation & non-falsifiable provenance)**:
   - Execute each build inside an isolated hosted build platform (for example, ephemeral single-use workers destroyed after job completion) with strict tenant/branch isolation and no shared mutable workspace or cross-job cache pollution between untrusted branches and release builds.
   - Keep provenance generation and signing credentials strictly inside the build platform control plane. User build scripts must never have read access to signing keys, OIDC token minting internals for provenance, or write access to the attestation output before signing.
   - Verify platform isolation through the cryptographically signed, allowlisted `runDetails.builder.id` identity and its audited platform security boundary—never rely on self-reported fields inside `runDetails.metadata` alone as proof of an ephemeral hosted builder.
2. **Beyond-L3 hardening — hermetic separation of fetch and build phases**:
   - Although optional under SLSA v1.0 Build L3, high-assurance pipelines should separate dependency prefetch from compilation/packaging. Once verified inputs are materialized, execute the build step with outbound network disabled (for example `--network=none` in container builds or an isolated air-gapped build namespace).
   - Forbid unpinned runtime downloads inside build scripts (`curl ... | sh`, unpinned `wget`, floating package installs, or `apt-get update` against mutable repositories without snapshot pinning).
3. **Beyond-L3 hardening — end-to-end digest pinning of all build inputs**:
   - Pin container base images by immutable digest (`FROM cgr.dev/chainguard/static@sha256:<64-hex>`), never by tag alone.
   - Pin CI workflow actions and reusable builders by full 40-character Git commit SHA rather than moving major tags (`@v4`).
   - Enforce locked, offline dependency resolution in toolchains: `npm ci --offline --ignore-scripts` (or audited scripts), `cargo build --locked --offline`, `go build -mod=readonly`, and record every fetched dependency URI + digest in `buildDefinition.resolvedDependencies`.
4. **Beyond-L3 hardening — deterministic builds & stripping non-deterministic metadata**:
   - Bit-for-bit reproducibility is not required for SLSA v1.0 Build L3 compliance, but enables independent verification without trusting a single builder instance.
   - Pin `SOURCE_DATE_EPOCH` to the source commit timestamp (UTC integer seconds), set `TZ=UTC` and `LC_ALL=C`.
   - Normalize archive metadata during packaging: deterministic file ordering, zeroed UID/GID, normalized permissions, and fixed mtime (`tar --sort=name --mtime="@${SOURCE_DATE_EPOCH}" --owner=0 --group=0 --numeric-owner`, `gzip -n`).
   - Strip build-host absolute paths, usernames, and build IDs from compiled binaries (`go build -trimpath`, `RUSTFLAGS="--remap-path-prefix=..."`, `-ffile-prefix-map` for C/C++).

## Troubleshooting & Triage Procedure

1. Run a two-pass clean-room rebuild check in separate temporary directories with different wall-clock times and compare SHA-256 digests:
   ```bash
   SOURCE_DATE_EPOCH=1735689600 TZ=UTC LC_ALL=C ./scripts/build-release.sh out-a
   sleep 2
   SOURCE_DATE_EPOCH=1735689600 TZ=UTC LC_ALL=C ./scripts/build-release.sh out-b
   sha256sum out-a/artifact.tar.gz out-b/artifact.tar.gz
   ```
2. If the two builds diverge, inspect structural differences with `diffoscope out-a/artifact.tar.gz out-b/artifact.tar.gz` to locate embedded timestamps, random zip/gzip headers, unsorted directory traversal, or leaked absolute build paths.
3. Audit CI workflow definitions for unpinned external references:
   ```bash
   grep -En "uses:\s+[^@]+@(main|master|v[0-9]+)" .github/workflows/*.yml
   grep -En "^FROM\s+[^@]+$" Dockerfile*
   ```
4. Verify `runDetails.builder.id` against the organization's exact allowlist of audited SLSA Build L3 hosted builders (for example, an immutable tag of a trusted reusable generator workflow) and verify the DSSE/Fulcio signature chain; use `runDetails.metadata` only for invocation tracing and log correlation, never as standalone proof that the runner was ephemeral or isolated.

## Anti-Patterns & Failure Signatures

- **Self-signed provenance inside build script**: Generating a provenance JSON file in the same shell step that compiles user code and signing it with a step-accessible credential violates SLSA Build L3 non-falsifiability.
- **Conflating Build L3 with hermeticity or trusting `runDetails.metadata` blindly**: Assuming a Build L3 badge automatically guarantees offline compilation, or trusting an unauthenticated `runDetails.metadata` label without verifying the signed `builder.id` identity, creates false security assurance.
- **Persistent runner cache contamination**: Reusing a shared self-hosted runner across PR and release jobs lets an untrusted PR poison local compiler caches or tool shims used by a subsequent release build.
- **Floating base image or Action tag**: Using `FROM node:22-alpine` or `uses: actions/checkout@v4` without a digest/commit SHA means rebuilding the exact same source commit tomorrow can produce different bytes.
- **Volatile archive headers**: Running `tar -czf` without `--sort=name`, `--mtime`, and `gzip -n` causes every rebuild to hash differently even when all input source bytes are identical.

## License

Original Apache-2.0 guidance authored with zero private data or credentials.
