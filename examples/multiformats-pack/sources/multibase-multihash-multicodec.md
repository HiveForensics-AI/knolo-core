# Multibase, multihash, and multicodec details

This note is an original summary of the multiformats specifications. It is not the
specification text.

## Multibase prefixes

| Prefix | Encoding | Notes |
| --- | --- | --- |
| `z` | base58btc | Bitcoin alphabet, no `0OIl` |
| `f` | base16 | lowercase hex |
| `F` | base16 | uppercase hex |
| `m` | base64 | standard alphabet, padding |
| `u` | base64url | URL-safe alphabet, no padding |
| `b` | base32 | lowercase, no padding |
| `k` | base36 | |

Two strings can decode to the same bytes under different prefixes. A verifier must
either accept a canonical prefix or decode first and compare bytes, never compare the
text.

## Multicodec codes

Codes are registered in a public table. Useful examples:

| Code | Name |
| --- | --- |
| 0x55 | raw |
| 0x71 | dag-cbor |
| 0x72 | dag-json |
| 0x12 | sha2-256 |
| 0x00 | identity |
| 0x13 | sha2-512 |
| 0x1b | keccak-256 |
| 0xed | ed25519-pub |

The table is append-only. Reusing a code for a different meaning is a compatibility
break, and codes are assigned by a registry, not by an implementation.

## Identity hash

The identity multihash (`0x00`) stores the content itself as the digest. It is legal
and useful for small values, but a consumer that assumes every multihash is a fixed
32-byte digest will misread it. Always use the declared length.

## Key encoding

Multikey is `<multicodec key type><key bytes>`, for example ed25519-pub (0xed) plus 32
bytes. It is not the same as a multihash and it is not a COSE key map; converting
between them is explicit work.

## Common mistakes

- Treating a base16 multibase string as a Knolo `sha256-...` digest.
- Ignoring the length field and hashing the remaining bytes.
- Accepting non-minimal varints.
- Assuming a CID's codec from its length instead of reading the code.
