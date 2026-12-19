# COSE header parameters

A COSE header map uses integer labels for registered parameters and can use text
labels for application data. This note is an original summary of RFC 9052 section 3.

## Registered common parameters

| Label | Name | Notes |
| --- | --- | --- |
| 1 | `alg` | Algorithm identifier; must be understood |
| 2 | `crit` | Array of header labels the verifier must understand |
| 3 | `content type` | MIME type as an integer or a string |
| 4 | `kid` | Key identifier, a bstr |
| 5 | `IV` | Initialization vector |
| 6 | `Partial IV` | Shortened IV for key derivation |

## `alg` must be protected

The algorithm is a security-critical parameter. If `alg` is only in the
unprotected header, an attacker can change it without invalidating the signature,
which is the classic algorithm-confusion attack. A verifier should take `alg`
from the protected header, or reject a message where the two disagree.

## `crit`

`crit` lists labels that a verifier must understand to process the message. RFC
9052 requires that:

- `crit` itself is in the protected header (an unprotected `crit` is not trusted),
- every label in `crit` appears in the message headers,
- a verifier that does not understand a listed label rejects the message.

This lets an extension force old implementations to fail rather than ignore it.

## Duplicate labels

The same label can appear in both the protected and unprotected buckets. RFC 9052
says a parameter must not appear twice, and a verifier must reject a message where
protected and unprotected headers carry the same label with different values.
Merging the maps with the unprotected one winning is a bug.

## `kid` is not identity

`kid` is a hint for selecting a key. It is not authenticated unless it is protected,
and it is not a principal name. A verifier must still check that the chosen key
belongs to the expected issuer.
