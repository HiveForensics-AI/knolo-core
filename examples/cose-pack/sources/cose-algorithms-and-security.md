# COSE algorithms, keys, and verification safety

RFC 9053 defines the initial algorithm and key registries for COSE. This note is an
original summary of the registry shape and the verification rules that follow from
it.

## Algorithm identifiers

Common values:

| Value | Name | Family |
| --- | --- | --- |
| -7 | `ES256` | ECDSA over P-256 with SHA-256 |
| -8 | `EdDSA` | Ed25519 or Ed448 |
| -37 | `PS256` | RSASSA-PSS with SHA-256 |
| 5 | `HMAC 256/256` | MAC |
| 1 | `A128GCM` | AEAD |

The signer and verifier must agree on the algorithm, and the algorithm must match
the key type. A verifier that accepts any algorithm the message names lets an
attacker swap a strong signature for a MAC under a public value, so pin an allowed
set.

## Key structures

A COSE key is a map with a key type (`kty`, label 1): `OKP` (1), `EC2` (2), `RSA` (3),
`symmetric` (4), plus algorithm-specific parameters (`crv`, `x`, `y`, `n`, `e`, `k`).
Key parameters are CBOR values, often bstrs, and integer parameters must not be
encoded as bstrs.

## Verification checklist

1. Take `alg` from the protected header only.
2. Reject protected/unprotected duplicate labels.
3. Check `crit` is protected, listed labels exist, and all are understood.
4. Rebuild `Sig_structure` from the raw protected bstr, not a re-encoded map.
5. Select a key by issuer and `kid`, then confirm the key belongs to that issuer.
6. Verify with the one algorithm you expect for that key.
7. Reject trailing bytes after the COSE array.
8. Treat a detached payload as application input, not as authenticated message data.

## Error handling

A failed verification must return a failure, never fall back to "unsigned but
accepted". Empty signature lists, `nil` signatures, and zero-length keys are
malformed, not merely weak.
