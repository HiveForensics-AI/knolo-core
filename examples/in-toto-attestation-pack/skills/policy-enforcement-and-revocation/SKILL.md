# Fail-Closed Attestation Policy and Key/Certificate Hygiene

Attestation pipelines fail silently when admission controllers accept unsigned fallbacks, skip timestamp verification, or confuse integrity with truth.

## Operational admission invariants

- Fail closed on missing attestations, unknown `predicateType`, malformed base64/JSON, or zero matching trusted signers.
- For short-lived keyless certificates (Sigstore Fulcio), verify the Signed Certificate Timestamp (SCT) AND transparency-log inclusion proof (Rekor) or RFC 3161 signed timestamp proving the signature was created within the certificate's short validity window.
- Pin your trusted root metadata (TUF root / KMS public keys) out of band in version-controlled configuration, rotate keys on schedule, and remember: an attestation proves cryptographic origin and integrity from a builder, not absence of logic bugs inside the source code.
