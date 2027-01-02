# FIPS 140-3 Approved Algorithms and Key-Size Floors

Operating in FIPS-approved mode restricts cryptographic operations to NIST-approved algorithms and minimum security strengths (NIST SP 800-131A Rev 2 / FIPS 140-3 IG). Always verify against the exact Security Policy of your validated CMVP module!

## Commonly approved vs disallowed algorithms

- **Symmetric encryption**: AES-128 / AES-192 / AES-256 in approved modes (GCM, CCM, CBC, CTR, XTS for storage, KW/KWP for key wrap). Note: **ChaCha20-Poly1305** is NOT a FIPS-approved algorithm (disable it in TLS cipher lists in FIPS mode!). Never use 3DES, RC4, Blowfish, or AES-ECB for general data.
- **Hashing & MAC**: SHA-256, SHA-384, SHA-512, SHA-512/256, SHA3-256/384/512, SHAKE128/256, HMAC-SHA2/SHA3, CMAC-AES, KMAC. Note: **MD5**, **BLAKE2/BLAKE3**, and **SHA-1** for digital signature generation are NOT approved (SHA-1 remains permitted only in narrowly scoped legacy verification/HMAC exceptions where the module's Security Policy allows).
- **Asymmetric / Key Agreement**: RSA (>= 2048-bit, PSS or approved PKCS#1 v1.5 per current SP 800-131A), ECDSA/ECDH on NIST curves (`P-256`, `P-384`, `P-521` — NOT `secp256k1` and NOT `Curve25519` unless explicitly covered by an approved FIPS 186-5 `Ed25519` module validation; X25519 key agreement requires verifying SP 800-56A/module policy!).
- **KDF / Password Hashing**: PBKDF2-HMAC-SHA256+ (SP 800-132), HKDF/KBKDF (SP 800-108/56C). Note: **Argon2** and **bcrypt** are currently outside FIPS-approved KDFs!
