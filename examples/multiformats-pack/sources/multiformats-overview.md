# Multiformats overview

Multiformats is a set of self-describing formats for hashes, addresses, and content
identifiers. The point is that a consumer can decode a value without being told out of
band which algorithm or encoding produced it. This note is an original summary of the
multibase, multicodec, and multihash specifications.

## Self-description

Each format stores a short code that identifies what follows:

- **multibase**: one character prefix names the text encoding (base58btc, base32,
  base64url, base16, ...).
- **multicodec**: an unsigned varint code names a content type or algorithm
  (raw = 0x55, dag-cbor = 0x71, sha2-256 = 0x12).
- **multihash**: a multicodec code for the hash function, then the digest length, then
  the digest bytes.
- **multiaddr**: a sequence of `protocol code + value` pairs for a network address.
- **multikey**: a multicodec key type code followed by the public key bytes.

## Multihash layout

```
<varint hash-function code><varint digest length><digest bytes>
```

For SHA-256 of 32 bytes: `12 20 <32 bytes>`, often written in base16 as
`f1220...` or base58btc as `Qm...`.

## Why varints

Codes are unsigned varints (7 bits per byte, high bit = continuation). Small codes
take one byte. A decoder must reject a non-minimal varint, or two encodings of the same
code produce two different strings for the same value.

## Content identifiers (CIDs)

A CID is `<multibase prefix><multibase(multicodec version, codec, multihash)>`. CIDv1
is `0x01` version, a multicodec content code, then a multihash. The version and codec
make the value self-describing: a reader knows it is dag-cbor content hashed with
sha2-256 without a hint.

## Where it is used

IPFS, IPLD, libp2p peer ids, and many content-addressed stores use these formats. Knolo
digests use a `sha256-` prefix with lowercase hex, which is a different convention: it
is not a multibase string, so a converter must not treat one as the other.
