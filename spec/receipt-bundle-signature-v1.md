# Portable receipt bundle signatures

The detached signature authenticates a byte sequence under a verifier-trusted
issuer key. It uses a separate envelope alongside the portable v1 receipt.
Existing portable receipt and V5 image formats retain their byte contracts.

## Envelope and signed message

The [signature envelope schema](../schemas/receipts/knolo-receipt-bundle-signature-v1.schema.json)
defines five required fields.

| Field          | Value                                                                     |
| -------------- | ------------------------------------------------------------------------- |
| `version`      | `knolo-receipt-bundle-signature-v1`                                       |
| `algorithm`    | `Ed25519`                                                                 |
| `keyId`        | A verifier-configured key identifier of 1 to 128 ASCII characters         |
| `bundleSha256` | `sha256-` followed by the lowercase SHA-256 hex digest of the bundle file |
| `signature`    | The 64-byte Ed25519 signature encoded as lowercase hex                    |

The key identifier starts with a letter or digit. Subsequent characters may
also be `_`, `-`, or `.`. Compute the bundle digest from its original bytes,
including any UTF-8 BOM and line endings.

Encode the array `[version, algorithm, keyId, bundleSha256]` using
[canonical CBOR](KIP-0003-canonical-encoding.md). Each element is a CBOR text
string. The version is the domain separator. Apply Ed25519 directly to the
encoded array. The SHA-256 digest is a field of the signed message.

## Trust and verification

Configure the [keyring](../schemas/receipts/knolo-receipt-bundle-keyring-v1.schema.json)
independently of the bundle and signature envelope. Each entry binds a unique
identifier to a unique raw 32-byte Ed25519 public key encoded as lowercase hex.
Verification uses the key matching the signed identifier and rejects unknown
keys, invalid signatures, and mismatched bundle digests.

Key validity is evaluated at verifier time using Unix milliseconds.
`notBefore` is inclusive. `notAfter` and `revokedAt` are exclusive.
Removing a key or reaching its expiration or revocation time rejects its
historical signatures as well. Rotation can retain the previous key while it
remains trusted. Receipt timestamps have no effect on key validity.

An authenticated bundle must still pass normal receipt verification. Query
replay, authorization evaluation, and evidence record checks follow the
[portable receipt bundle guide](../docs/guides/receipt-bundle.md). Evidence tool
execution requires separate evidence.

## Conformance

The [signature fixture](../conformance/receipts/v1/signature.fixture.json)
provides the exact byte input, the expected CBOR signing payload, the detached
envelope, and the trusted public key. Its byte input includes a BOM and CRLF
and exercises authentication independently of receipt replay.
