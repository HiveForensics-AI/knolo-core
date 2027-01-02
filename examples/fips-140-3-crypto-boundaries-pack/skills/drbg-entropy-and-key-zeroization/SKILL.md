# Entropy, Approved DRBGs, GCM IV Rules, and Zeroization

FIPS 140-3 enforces strict rules around randomness generation, IV uniqueness, and clearing Sensitive Security Parameters (SSPs) from memory.

## Operational invariants

- Generate all keys, nonces, salts, and session secrets exclusively via the validated module's NIST SP 800-90A approved DRBG (`CTR_DRBG`, `Hash_DRBG`, `HMAC_DRBG`) seeded from an SP 800-90B compliant entropy source.
- For **AES-GCM**, obey FIPS 140-3 IG C.H: NEVER construct arbitrary caller-supplied IVs outside the module for AES-GCM encryption in FIPS mode unless meeting the exact deterministic counter + fixed-field uniqueness requirements (TLS 1.3/1.2 internal IV construction or module-internal DRBG/counter IV generation) — IV reuse under one AES-GCM key breaks both confidentiality and authenticity catastrophically!
- Zeroize plaintext private keys, symmetric keys, and intermediate key-derivation buffers in memory promptly after use (`OPENSSL_cleanse` / explicit zeroing) and never write plaintext SSPs to logs, crash dumps, or swap.
