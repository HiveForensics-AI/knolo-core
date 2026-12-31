# HKDF known-answer tests

Use these known-answer vectors to check a crypto implementation offline. The three HKDF-SHA-256 test cases from RFC 5869 Appendix A: basic operation, long inputs, and zero-length salt and info. PRK values are not repeated here; the oracle recomputes extract-and-expand and checks the final OKM.

Every vector below is also recomputed by the local oracle in this pack (`oracle.mjs`) with Node's built-in OpenSSL bindings: it reads the vectors from the packed image and fails if any recomputed value differs. Source: RFC 5869 Appendix A. The RFC texts are BSD-licensed code components; the NIST publications are works of the United States government.

## Vectors

```json
{"id":"hkdf-sha256-rfc5869-case-1","group":"hkdf","input":{"algorithm":"hkdf-sha256","ikm":"0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b","salt":"000102030405060708090a0b0c","info":"f0f1f2f3f4f5f6f7f8f9","length":42},"expected":"3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865"}
```

```json
{"id":"hkdf-sha256-rfc5869-case-2","group":"hkdf","input":{"algorithm":"hkdf-sha256","ikm":"000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f202122232425262728292a2b2c2d2e2f303132333435363738393a3b3c3d3e3f404142434445464748494a4b4c4d4e4f","salt":"606162636465666768696a6b6c6d6e6f707172737475767778797a7b7c7d7e7f808182838485868788898a8b8c8d8e8f909192939495969798999a9b9c9d9e9fa0a1a2a3a4a5a6a7a8a9aaabacadaeaf","info":"b0b1b2b3b4b5b6b7b8b9babbbcbdbebfc0c1c2c3c4c5c6c7c8c9cacbcccdcecfd0d1d2d3d4d5d6d7d8d9dadbdcdddedfe0e1e2e3e4e5e6e7e8e9eaebecedeeeff0f1f2f3f4f5f6f7f8f9fafbfcfdfeff","length":82},"expected":"b11e398dc80327a1c8e7f78c596a49344f012eda2d4efad8a050cc4c19afa97c59045a99cac7827271cb41c65e590e09da3275600c2f09b8367793a9aca3db71cc30c58179ec3e87c14c01d5c1f3434f1d87"}
```

```json
{"id":"hkdf-sha256-rfc5869-case-3","group":"hkdf","input":{"algorithm":"hkdf-sha256","ikm":"0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b","salt":"","info":"","length":42},"expected":"8da4e775a563c18f715f802a063c5a31b8a11f5c5ee1879ec3454e5f3c738d2d9d201395faa4b61a96c8"}
```

## How to recompute

Node 20+ recomputes every vector with the built-in `node:crypto` module; `oracle.mjs` in this pack does exactly that against the packed image bytes. A conforming implementation must produce the expected value byte for byte. A receipt proves the image bytes were the ones searched; it does not certify the algorithm implementation.
