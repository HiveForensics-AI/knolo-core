# JWT (RFC 7519) — registered claims and validation

Registered claims are iss (issuer), sub (subject), aud (audience), exp
(expiration time), nbf (not before), iat (issued at), and jti (JWT ID). exp,
nbf, and iat are NumericDate values: seconds since the Unix epoch. A verifier
must check exp and nbf against its own clock with a small allowed skew, and
must reject a token whose aud does not include it. The signature is checked
with the key the alg names; a verifier must not trust the alg field to choose
a weaker algorithm than expected (the none-algorithm attack), and must reject
alg none unless it explicitly allows unsigned tokens.
