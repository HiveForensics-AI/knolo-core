# Cryptographic Module Boundaries and Bypass Traps

Using an "AES-256-GCM" implementation does NOT satisfy FIPS 140-3 unless the operation executes INSIDE a CMVP-validated cryptographic module operating in its documented approved mode!

## The #1 audit failure: shadow unvalidated crypto libraries

- Audit every transitive dependency for pure-JS, pure-Go, pure-Rust, or vendored C crypto implementations (such as `tweetnacl`, `@noble/hashes`, `crypto-js`, `ring`, default Go `crypto/*` without BoringCrypto / Microsoft Go / Go 1.24 native FIPS module, or statically linked non-FIPS OpenSSL) that silently bypass the OS/OpenSSL FIPS provider!
- Verify exact CMVP certificate number, module version, OS/CPU Operational Environment (OE), and `Security Policy` installation rules (for OpenSSL 3.x: load the `fips` provider explicitly via `fipsmodule.cnf` + `EVP_default_properties_enable_fips(NULL, 1)` AND block fallback to the `default` provider for security-relevant crypto).
- Document clearly which non-security uses of hashes (for example non-cryptographic bloom filters or hash-table bucketing) lie outside the security boundary vs which operations protect Sensitive Security Parameters (SSPs).
