# JWT best current practices (RFC 8725)

RFC 8725 lists the mistakes that turned JWTs into vulnerabilities. This note is an
original summary of its recommendations.

## Algorithm and key

1. Perform algorithm verification: the application decides which algorithm it
   expects, not the token.
2. Use asymmetric algorithms for tokens that cross a trust boundary; a shared HMAC
   secret is a bearer secret that every verifier knows.
3. Do not trust the `alg` header, and reject `none`.
4. Prevent key confusion: an RSA public key must never be usable as an HMAC secret.
5. Validate the key: type, size, curve, and usage.
6. Use a `kid` for rotation, but do not assume global uniqueness.

## Claims

7. Validate all claims you rely on: `iss`, `aud`, `exp`, `nbf`, `iat`, plus app
   claims.
8. Use explicit typing (`typ: "JWT"` or an application type) and check it, to
   prevent cross-JWT confusion between two services that share a key.
9. Do not use a JWT as a session cookie if you can avoid it; if you must, bind it to
   the client (DPoP, mTLS) or at least to a server-side session, because it is a
   bearer token.
10. For encrypted tokens, use JWE with a key-management algorithm, and remember that
    the inner plaintext may itself be a JWT (`cty: "JWT"`).

## Implementation

11. Use a maintained JOSE library; do not hand-roll base64url or JSON parsing.
12. Reject tokens with duplicate header or claim keys.
13. Bound token size before parsing.
14. Keep `exp` short and use refresh tokens for longevity.
15. Log verification failures without logging the token.

## Common real-world failures

- `alg: none` accepted.
- HS256 with the server's RSA public key.
- `aud` not checked, so a token for another service is accepted.
- `exp` ignored.
- JWKS fetched from a URL in the token.
- `kid` used as a file path when loading a local key (path traversal).
