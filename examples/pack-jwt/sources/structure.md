# JWT (RFC 7519) — the three-part structure

A JWT is three base64url-encoded parts joined by periods: header, payload,
and signature, written header.payload.signature. The header is a JSON object
naming the token type (typ, usually JWT) and the signing algorithm (alg). The
payload is a JSON object of claims. The signature covers the header and
payload and is produced with the algorithm named in the header. A JWS JWT is
signed; a JWE JWT is encrypted and has five parts. Base64url omits padding and
uses hyphen and underscore, so a JWT survives in URLs and headers.
