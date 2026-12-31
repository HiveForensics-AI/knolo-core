# Digest examples

Use these known-answer vectors to check a crypto implementation offline. The standard one-block digest examples for SHA-256 and SHA-512 (FIPS 180-4) and SHA3-256 and SHA3-512 (FIPS 202) over the message "abc".

Every vector below is also recomputed by the local oracle in this pack (`oracle.mjs`) with Node's built-in OpenSSL bindings: it reads the vectors from the packed image and fails if any recomputed value differs. Source: FIPS 180-4 and FIPS 202. The RFC texts are BSD-licensed code components; the NIST publications are works of the United States government.

## Vectors

```json
{"id":"digest-sha256-abc","group":"digest","input":{"algorithm":"sha256","message":"abc","messageEncoding":"utf8"},"expected":"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"}
```

```json
{"id":"digest-sha512-abc","group":"digest","input":{"algorithm":"sha512","message":"abc","messageEncoding":"utf8"},"expected":"ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f"}
```

```json
{"id":"digest-sha3-256-abc","group":"digest","input":{"algorithm":"sha3-256","message":"abc","messageEncoding":"utf8"},"expected":"3a985da74fe225b2045c172d6bd390bd855f086e3e9d525b46bfe24511431532"}
```

```json
{"id":"digest-sha3-512-abc","group":"digest","input":{"algorithm":"sha3-512","message":"abc","messageEncoding":"utf8"},"expected":"b751850b1a57168a5693cd924b6b096e08f621827444f70d884f5d0240d2712e10e116e9192af3c91a7ec57647e3934057340b4cf408d5a56592f8274eec53f0"}
```

## How to recompute

Node 20+ recomputes every vector with the built-in `node:crypto` module; `oracle.mjs` in this pack does exactly that against the packed image bytes. A conforming implementation must produce the expected value byte for byte. A receipt proves the image bytes were the ones searched; it does not certify the algorithm implementation.
