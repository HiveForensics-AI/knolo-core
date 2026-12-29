# JWT structure and claims (RFC 7519)

A JSON Web Token is a signed (JWS) or encrypted (JWE) sequence of claims. This note is
an original summary of RFC 7519 and the JOSE building blocks.

## Compact serialization

```
header.payload.signature          (JWS, 3 parts)
header.encrypted_key.iv.ciphertext.tag   (JWE, 5 parts)
```

Each part is base64url without padding. The header is JSON with `alg` and optionally
`kid`, `typ`, `cty`, `crit`. The payload is JSON claims (or arbitrary bytes for
`cty`-typed content).

## Registered claims

| Claim | Meaning | Validation |
| --- | --- | --- |
| `iss` | Issuer | Exact match against a trusted issuer |
| `sub` | Subject | Scoped to the issuer |
| `aud` | Audience | Must include your identifier |
| `exp` | Expiration (NumericDate) | `now < exp` |
| `nbf` | Not before | `now >= nbf` |
| `iat` | Issued at | Not far in the future |
| `jti` | Token id | Replay cache if used |

NumericDate is seconds since the epoch, and it may be fractional. A token that claims
milliseconds is 1000x in the future.

## Private claims

Applications add their own (`scope`, `roles`, `cnf`, `nonce`). Namespace collisions are
real: keep them documented, and do not override a registered claim's meaning.

## Nested JWTs

A JWT can be a claim inside another (`cty: "JWT"`). Parse the outer one, verify it,
then parse the inner one as a separate untrusted value.

## JWK and JWKS

A JSON Web Key is a JSON object (`kty`, `crv`, `x`, `y`, `n`, `e`, `kid`, `use`,
`alg`). A JWK Set is `{ "keys": [ ... ] }` served at `jwks_uri`. A `kid` selects a key
but is not unique across issuers.

## JWE

Encrypted tokens have five parts and the header names `enc` (content encryption) in
addition to `alg` (key management). A JWS reader that receives a JWE sees five parts
and must reject it, not treat the encrypted key as a signature.
