# Verifying a JWT correctly

This note is an original summary of the verification rules in RFC 7519 section 7.2
and RFC 7515 section 5.2, plus the practical JOSE pitfalls.

## Order of operations

1. **Split and bound**: exactly 3 parts for a JWS; each part valid base64url; total
   size bounded.
2. **Parse the header as JSON** with a strict parser (no duplicate keys).
3. **Reject unexpected `alg`** against a configured allowlist for this issuer. Do
   not accept `none`.
4. **Select a key**: by `kid` from the issuer's JWKS (cached), filtered by `kty`,
   `use = sig`, and key_ops. Refetch once on unknown `kid`, then fail.
5. **Verify the signature** over `header.payload` (the exact base64url text, not
   re-serialized JSON).
6. **Parse the payload** only after the signature verifies.
7. **Validate claims**: `iss` (exact), `aud`, `exp`, `nbf`, `iat`, `jti` if used.
8. **Apply application policy**: scope, `cnf`, tenant.

## Algorithm confusion

A verifier that takes `alg` from the token and passes the key to a generic library can
be fooled: HMAC with the RSA public key as the secret, or `none`. Pin the algorithm per
issuer, and check the key type matches.

## The exact bytes

`base64url(header) + "." + base64url(payload)` is the signing input. If you decode,
re-encode, and verify, a non-canonical encoding changes the bytes and either fails a
valid token or accepts a different one.

## JWKS handling

- Fetch over HTTPS from the issuer's `jwks_uri`.
- Cache with the HTTP cache headers, and bound the cache lifetime.
- Reject a key with `use: enc` for signature verification.
- A `kid` collision across issuers: key selection must be per issuer.

## Clock skew

Allow a small leeway (for example 60 s) on `exp`/`nbf`, not "ignore expiration". A
token with a missing `exp` should be rejected unless the issuer's policy says
otherwise.

## Claims are not authorization

A valid signature says the issuer said these claims. Whether `role: admin` should be
trusted is your policy, and whether the user still has that role is a second check.
