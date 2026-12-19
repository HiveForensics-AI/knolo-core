# Validating an ID token

This note is an original summary of the ID token validation rules in OIDC Core 1.0
section 3.1.3.7 and the JWT/JWS guidance they depend on.

## Checklist

1. **Parse only what you expect.** The token is three base64url parts; reject
   anything else.
2. **Algorithm.** Use the algorithm the OP registered for the client (or a pinned
   allowlist). Never take `alg` from the token and accept `none` or a symmetric
   algorithm when you expect RSA/EC/EdDSA. This is the JWT algorithm-confusion bug.
3. **Signature.** Verify with the key selected by `kid` from the OP's JWKS, fetched
   over HTTPS from the issuer's `jwks_uri`. If `kid` is unknown, refetch once (key
   rotation), then fail.
4. **Issuer.** `iss` must equal exactly the issuer you configured, byte for byte.
5. **Audience.** `aud` must contain your `client_id`. If it has several values,
   require `azp` to be your client.
6. **Expiry.** `now < exp` with a small clock skew, and `iat` is not far in the
   future. Reject a token with no `exp`.
7. **Nonce.** If the flow sent a `nonce`, the ID token's `nonce` must equal it. This
   stops a token from another session being replayed.
8. **Code binding.** In the code flow, check `c_hash` when it is present.
9. **Subject.** Use `(iss, sub)` as the user key.

## JWKS details

- Keys are JWK objects with `kty`, `kid`, `use`, `alg`. Select by `kid` and by the
  key type the algorithm needs.
- Reject a key whose `use` is not `sig` for ID token verification.
- Cache the JWKS with the HTTP cache headers, and refetch on an unknown `kid`.

## What the ID token does not say

The ID token proves authentication by the OP at `iat`. It does not authorize
anything: the access token carries authorization, and the RP's own session and
policy decide what the user may do. A valid ID token from a legitimate OP for a
different RP is not valid for you.
