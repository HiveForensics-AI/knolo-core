# AEAD known-answer test

Use these known-answer vectors to check a crypto implementation offline. The single RFC 8439 section 2.8.2 AEAD_CHACHA20_POLY1305 test vector: the well-known sunscreen message with a 12-byte nonce and a 12-byte AAD. The expected value is the ciphertext and the 16-byte Poly1305 tag, joined with a colon.

Every vector below is also recomputed by the local oracle in this pack (`oracle.mjs`) with Node's built-in OpenSSL bindings: it reads the vectors from the packed image and fails if any recomputed value differs. Source: RFC 8439 section 2.8.2. The RFC texts are BSD-licensed code components; the NIST publications are works of the United States government.

## Vectors

```json
{"id":"chacha20-poly1305-rfc8439-2-8-2","group":"aead","input":{"algorithm":"chacha20-poly1305","key":"808182838485868788898a8b8c8d8e8f909192939495969798999a9b9c9d9e9f","nonce":"070000004041424344454647","aad":"50515253c0c1c2c3c4c5c6c7","plaintext":"4c616469657320616e642047656e746c656d656e206f662074686520636c617373206f66202739393a204966204920636f756c64206f6666657220796f75206f6e6c79206f6e652074697020666f7220746865206675747572652c2073756e73637265656e20776f756c642062652069742e"},"expected":"d31a8d34648e60db7b86afbc53ef7ec2a4aded51296e08fea9e2b5a736ee62d63dbea45e8ca9671282fafb69da92728b1a71de0a9e060b2905d6a5b67ecd3b3692ddbd7f2d778b8c9803aee328091b58fab324e4fad675945585808b4831d7bc3ff4def08e4b7a9de576d26586cec64b6116:1ae10b594f09e26a7e902ecbd0600691"}
```

## How to recompute

Node 20+ recomputes every vector with the built-in `node:crypto` module; `oracle.mjs` in this pack does exactly that against the packed image bytes. A conforming implementation must produce the expected value byte for byte. A receipt proves the image bytes were the ones searched; it does not certify the algorithm implementation.
