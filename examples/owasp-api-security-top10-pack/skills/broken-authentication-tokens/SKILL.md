# Authentication, JWT Validation, and Credential Flows (API2:2023)

Audit every endpoint that mints, refreshes, verifies, or resets credentials.

## Token verification invariants

- Pin allowed signature algorithms in verifier configuration (for example `EdDSA` or `ES256`); never accept `alg: none` or trust the unverified JWT header `alg` to choose between HMAC shared secrets and RSA/ECDSA public keys.
- Validate `iss`, `aud`, `exp`, `nbf`, and clock-skew bounds on every request; reject tokens missing `exp` or minted for a sibling service audience.
- Restrict JWKS key lookups to a preconfigured HTTPS issuer allowlist; never dereference attacker-controlled `jku` or `x5u` header URLs.
- Store opaque refresh tokens hashed (SHA-256 or Argon2id) with rotation and reuse detection so a replayed rotated refresh token revokes the entire token family.

## Credential stuffing, OTP, and password reset controls

- Apply constant-time comparison for API keys, webhook HMAC signatures, and recovery tokens; avoid leaking account existence via response timing or differentiated error bodies where policy requires uniform responses.
- Bound OTP and magic-link verification attempts per account and per token (for example max 5 attempts within 10 minutes), invalidate codes immediately after first use, and enforce minimum entropy (at least 128 bits for opaque reset tokens).
- Keep bearer tokens out of URL query strings so reverse proxies, browser history, and telemetry collectors do not persist live credentials.
