# Self-Tests, Fail-Closed Error States, and Audit Readiness

A FIPS 140-3 module MUST verify its own binary integrity (HMAC-SHA256 / digital signature) and run Known Answer Tests (KATs / CASTs) before exposing any approved cryptographic service.

## Verifying runtime FIPS enforcement

- Confirm startup checks fail CLOSED: if integrity verification or a power-up self-test fails, the module MUST enter an error state and refuse ALL cryptographic operations and SSP output (never silently fall back to non-FIPS mode!).
- Add automated CI/runtime smoke tests inside your production container verifying:
  1. Approved operations (`AES-256-GCM`, `SHA-256`, `ECDSA P-256`) succeed via the FIPS provider.
  2. Unapproved operations (`MD5` for crypto/TLS, `ChaCha20-Poly1305` cipher negotiation) are actively REJECTED at runtime when FIPS mode is enabled (`openssl md5` fails or `EVP_default_properties_is_fips_enabled` returns `1`).
- Keep a versioned bill of materials listing exact CMVP certificate numbers, module versions, Security Policy links, and tested OS/kernel versions for assessors. This pack is an engineering checklist, not formal CMVP compliance certification.
