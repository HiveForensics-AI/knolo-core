---
name: ci-gate-fail-closed-policy
description: Enforce fail-closed CI/CD release gates, reject missing provenance or expired/revoked signers, support offline air-gapped verification, and archive tamper-evident audit receipts.
license: Apache-2.0
---

# CI/CD Release Gate Fail-Closed Policy

## Threat Model & Scope

Supply-chain controls collapse when CI/CD release gates or admission controllers degrade to fail-open behavior under network blips, missing attestations, expired certificates, or misconfigured policy files. A release gate must reject by default (`default: deny`) unless every cryptographic, provenance, SBOM, and policy check succeeds deterministically.

## Verification Rules

1. **Strict Fail-Closed Policy Matrix (`default: deny`)**:
   - Exit non-zero and block promotion/deployment on any of the following conditions:
     - Missing SLSA v1.0 provenance attestation or missing required SBOM attestation.
     - Malformed DSSE envelope, invalid signature, or unrecognized media/predicate type.
     - Policy file unreadable, schema-invalid, or failing its pinned policy digest (`policyRoot` / SHA-256).
     - Unreachable external transparency log or timeout when online mode is configured—never catch errors and warn-only.
2. **Certificate expiry, Trusted Root vs policy trust boundary, and revocation enforcement**:
   - For short-lived keyless certificates (Fulcio/OIDC), require a verified timestamp proof (Rekor transparency log inclusion proof + Signed Entry Timestamp or RFC 3161 TSA timestamp) proving the signature was created strictly inside the certificate's `[notBefore, notAfter]` validity window. Reject signatures with expired certificates lacking a valid signing-time proof.
   - Separate Sigstore cryptographic root management from workload identity policy:
     - **Trusted Root (`trusted_root.json` / TUF root metadata)** governs cryptographic trust anchors only: Fulcio CA certificate chains, Certificate Transparency (CT) log keys, Rekor transparency log keys, and RFC 3161 TSA certificates along with their `validFor` start/end windows.
     - **Verification Policy (allowlist / denylist)** governs workload-level authorization and revocation: allowed `builder.id` URIs, `certificate-oidc-issuer`, `certificate-identity` / SAN patterns, and explicit denylists for revoked or compromised signers and workflows.
   - Pin both the Trusted Root digest and the verification policy digest independently; never expect `trusted_root.json` to revoke an individual workflow `builder.id`, and never bypass Trusted Root expiry checks via policy allowlists.
   - Enforce minimum SLSA level per environment (for example, staging requires signed provenance + SBOM; production strictly requires SLSA Build L3 isolated builder + pinned source tag).
3. **Offline / Air-Gapped Re-Verification**:
   - Distribute self-contained verification bundles (artifact digest + DSSE attestation + certificate chain + Merkle inclusion proof + timestamp) alongside a version-pinned Trusted Root JSON committed in release governance.
   - Verify offline with zero live registry or Rekor network calls so production admission gates stay deterministic and immune to transient external outages without weakening security.
4. **Immutable Audit Receipt Archiving**:
   - Emit a structured, redacted audit receipt for every gate decision recording: evaluated artifact `byteSha256`, state/policy root (`policyRoot` / policy SHA-256), trusted root version, principal/gate identity, decision (`allow` or `deny`), and machine-readable denial code.
   - If the audit receipt directory is unwritable or receipt persistence fails, fail closed (`AUDIT_UNAVAILABLE`) and refuse to promote the artifact.
   - Treat every receipt as an integrity proof of deterministic policy evaluation, never as universal proof that code is vulnerability-free: a receipt is an integrity check; it does not mean a claim is proven.

## Troubleshooting & Triage Procedure

1. Reproduce a gate denial locally in offline mode using the exact pinned policy and trusted root:
   ```bash
   cosign verify-attestation \
     --offline \
     --trusted-root ./policy/trusted_root.json \
     --bundle ./release/artifact.slsa.bundle.json \
     --type https://slsa.dev/provenance/v1 \
     --certificate-oidc-issuer https://token.actions.githubusercontent.com \
     --certificate-identity-regexp '^https://github\.com/org/repo/\.github/workflows/release\.yml@refs/tags/v[0-9]+\.[0-9]+\.[0-9]+$' \
     registry.example/app@sha256:<64-hex>
   ```
2. Inspect denial reason codes systematically:
   - `MISSING_PROVENANCE` / `MISSING_SBOM`: Confirm the build job uploaded the attestation bundle for the exact digest being promoted.
   - `EXPIRED_SIGNER_NO_TIMESTAMP`: Re-bundle with a valid Rekor inclusion proof or RFC 3161 timestamp; do not extend certificate expiry checks by disabling clock validation.
   - `REVOKED_IDENTITY` / `UNTRUSTED_ROOT`: Rotate to the newly pinned builder or trusted root via reviewed governance PR rather than passing ad-hoc skip flags.
   - `POLICY_ROOT_MISMATCH`: Verify the gate is reading the pinned policy revision from the protected branch, not an untrusted PR workspace copy.
3. Confirm fail-closed negative tests run in CI on every policy change: assert that a 1-byte tampered artifact, a tampered receipt/plan, a missing attestation, and an unrecognized builder all exit non-zero.

## Anti-Patterns & Failure Signatures

- **Warn-only / `continue-on-error: true` gates**: Logging verification failures without blocking deployment turns supply-chain verification into decorative telemetry.
- **Fail-open fallback on missing provenance**: Rules written as `if provenance exists then verify else allow` let attackers bypass checks simply by omitting the attestation.
- **Loading verification policy from the untrusted PR branch**: Allowing a PR to edit the same policy file that gates its own merge lets an attacker weaken `builder.id` or `default: deny` in the same commit.
- **Skipping audit persistence on disk failure**: Returning `allow` when audit logging fails destroys forensic traceability for compromised releases.

## License

Original Apache-2.0 guidance authored with zero private data or credentials.
