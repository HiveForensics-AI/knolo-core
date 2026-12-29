# Verifying a DPoP proof

This note is an original summary of the validation rules in RFC 9449 section 4.3 and
the token-binding requirements.

## Resource server checks

1. There is exactly one `DPoP` header and one `Authorization: DPoP` token.
2. The proof parses as a JWS and `typ` is `dpop+jwt`.
3. The `jwk` header is present, is a public key, and has no symmetric `k` member.
   Reject a proof that carries a private key member.
4. `alg` is in the server's allowlist and matches the `jwk` key type.
5. The signature verifies with the embedded `jwk`.
6. `htm` equals the request method (case-sensitive, uppercase).
7. `htu` equals the request URI after normalization: scheme and host lowercase,
   default port removed, no query or fragment.
8. `iat` is within a small window of now.
9. `jti` is unique for that key within the window (a cache).
10. If the access token is a JWT, `ath` equals base64url(SHA-256(token)).
11. The proof key thumbprint equals `cnf.jkt` in the access token.
12. If a nonce is required, the proof's `nonce` matches the current server nonce.

## Authorization server checks (token endpoint)

Same steps 1 to 9, with `htm: POST` and `htu` of the token endpoint, and no `ath`.
Then issue a token bound to the proof key.

## Refresh tokens

A DPoP-bound refresh token must also be presented with a proof at the token endpoint.
If the key changed, the server can decide to reject or to re-bind with a new proof.

## Common implementation bugs

- Skipping the `jkt` comparison: the proof is valid but for a different key.
- Caching `jti` per user instead of per key, or not at all.
- Comparing `htu` as a string without normalization, so `https://a` and `https://a:443/`
  disagree or two different resources compare equal.
- Accepting `alg: none` or an HMAC alg with the embedded public key as secret.
- Reading the token from `Authorization: Bearer` while still accepting the proof.
