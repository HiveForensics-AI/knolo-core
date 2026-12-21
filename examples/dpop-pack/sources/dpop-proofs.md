# DPoP proofs (RFC 9449)

Demonstrating Proof of Possession (DPoP) binds an OAuth access token to a client-held
key, so a stolen bearer token is useless without the private key. This note is an
original summary of RFC 9449.

## The proof is a JWT

A DPoP proof is a JWS with:

| Part | Value |
| --- | --- |
| `typ` header | `dpop+jwt` |
| `alg` header | an asymmetric algorithm (EdDSA, ES256, ...) |
| `jwk` header | the client's **public** key as JWK |
| `htm` claim | the HTTP method |
| `htu` claim | the HTTP URI without query or fragment |
| `iat` claim | issue time |
| `jti` claim | unique identifier for replay detection |
| `ath` claim | hash of the access token (resource requests) |
| `nonce` claim | server-provided nonce (optional) |

The proof is sent in the `DPoP` header, not `Authorization`.

## Token request

At the token endpoint the client sends a proof with `htm: POST`,
`htu: <token endpoint>`, no `ath`, and requests `token_type: DPoP`. The authorization
server checks the proof, then binds the issued access token to the proof key:
the token (JWT) has `cnf: { jkt: <JWK thumbprint> }`, or the server records the
thumbprint for an opaque token.

## Resource request

For every API call the client sends:

```
Authorization: DPoP <access-token>
DPoP: <proof with htm, htu, ath = base64url(sha256(access-token)), iat, jti>
```

The resource server verifies the proof and compares the proof key's thumbprint with
the token's `cnf.jkt`.

## Nonces

A server can require a nonce to slow replay: it returns `DPoP-Nonce` and
`use_dpop_nonce`, and the client retries with the nonce in the proof. This is the
mechanism that makes replay practically hard.

## Thumbprint

`jkt` is the base64url SHA-256 of the canonical JWK (RFC 7638), using only the required
members (`kty`, `crv`, `x`, `y` for EC; `kty`, `n`, `e` for RSA; `kty`, `crv`, `x` for
OKP).
