# PBKDF2 known-answer tests

Use these known-answer vectors to check a crypto implementation offline. The six PBKDF2-HMAC-SHA-1 test cases from RFC 6070 section 2, from one iteration to sixteen million, including multi-block passwords and salts, and a password and salt containing literal NUL bytes.

Every vector below is also recomputed by the local oracle in this pack (`oracle.mjs`) with Node's built-in OpenSSL bindings: it reads the vectors from the packed image and fails if any recomputed value differs. Source: RFC 6070 section 2. The RFC texts are BSD-licensed code components; the NIST publications are works of the United States government.

## Vectors

```json
{"id":"pbkdf2-hmac-sha1-rfc6070-case-1","group":"pbkdf2","input":{"algorithm":"pbkdf2-hmac-sha1","password":"password","salt":"salt","iterations":1,"dkLen":20},"expected":"0c60c80f961f0e71f3a9b524af6012062fe037a6"}
```

```json
{"id":"pbkdf2-hmac-sha1-rfc6070-case-2","group":"pbkdf2","input":{"algorithm":"pbkdf2-hmac-sha1","password":"password","salt":"salt","iterations":2,"dkLen":20},"expected":"ea6c014dc72d6f8ccd1ed92ace1d41f0d8de8957"}
```

```json
{"id":"pbkdf2-hmac-sha1-rfc6070-case-3","group":"pbkdf2","input":{"algorithm":"pbkdf2-hmac-sha1","password":"password","salt":"salt","iterations":4096,"dkLen":20},"expected":"4b007901b765489abead49d926f721d065a429c1"}
```

```json
{"id":"pbkdf2-hmac-sha1-rfc6070-case-4","group":"pbkdf2","input":{"algorithm":"pbkdf2-hmac-sha1","password":"password","salt":"salt","iterations":16777216,"dkLen":20},"expected":"eefe3d61cd4da4e4e9945b3d6ba2158c2634e984"}
```

```json
{"id":"pbkdf2-hmac-sha1-rfc6070-case-5","group":"pbkdf2","input":{"algorithm":"pbkdf2-hmac-sha1","password":"passwordPASSWORDpassword","salt":"saltSALTsaltSALTsaltSALTsaltSALTsalt","iterations":4096,"dkLen":25},"expected":"3d2eec4fe41c849b80c8d83662c0e44a8b291a964cf2f07038"}
```

```json
{"id":"pbkdf2-hmac-sha1-rfc6070-case-6","group":"pbkdf2","input":{"algorithm":"pbkdf2-hmac-sha1","password":"pass\u0000word","salt":"sa\u0000lt","iterations":4096,"dkLen":16},"expected":"56fa6aa75548099dcc37d7f03425e0c3"}
```

## How to recompute

Node 20+ recomputes every vector with the built-in `node:crypto` module; `oracle.mjs` in this pack does exactly that against the packed image bytes. A conforming implementation must produce the expected value byte for byte. A receipt proves the image bytes were the ones searched; it does not certify the algorithm implementation.
