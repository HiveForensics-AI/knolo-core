# AES single-block known-answer tests

Use these known-answer vectors to check a crypto implementation offline. Single-block electronic codebook tests for AES-128, AES-192, and AES-256 from FIPS 197 Appendix C. The key is the sequence of its own byte indices and the plaintext is the standard test block; the expected ciphertext is what any conforming AES implementation must produce.

Every vector below is also recomputed by the local oracle in this pack (`oracle.mjs`) with Node's built-in OpenSSL bindings: it reads the vectors from the packed image and fails if any recomputed value differs. Source: FIPS 197 Appendix C. The RFC texts are BSD-licensed code components; the NIST publications are works of the United States government.

## Vectors

```json
{"id":"aes-128-ecb-fips197","group":"aes","input":{"algorithm":"aes-128-ecb","key":"000102030405060708090a0b0c0d0e0f","plaintext":"00112233445566778899aabbccddeeff"},"expected":"69c4e0d86a7b0430d8cdb78070b4c55a"}
```

```json
{"id":"aes-192-ecb-fips197","group":"aes","input":{"algorithm":"aes-192-ecb","key":"000102030405060708090a0b0c0d0e0f1011121314151617","plaintext":"00112233445566778899aabbccddeeff"},"expected":"dda97ca4864cdfe06eaf70a0ec0d7191"}
```

```json
{"id":"aes-256-ecb-fips197","group":"aes","input":{"algorithm":"aes-256-ecb","key":"000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f","plaintext":"00112233445566778899aabbccddeeff"},"expected":"8ea2b7ca516745bfeafc49904b496089"}
```

## How to recompute

Node 20+ recomputes every vector with the built-in `node:crypto` module; `oracle.mjs` in this pack does exactly that against the packed image bytes. A conforming implementation must produce the expected value byte for byte. A receipt proves the image bytes were the ones searched; it does not certify the algorithm implementation.
