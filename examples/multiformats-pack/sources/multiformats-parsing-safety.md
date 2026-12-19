# Parsing multiformats safely

Self-describing formats move trust from the transport to the parser: the bytes say what
they are, so the parser must not believe them blindly. This note collects the safety
rules that follow from the multiformats design.

## Bounds before allocation

A multihash declares a digest length. Check it against the remaining input before
reading, and check that the length matches the hash function's expected size when the
code is known. A `0x12` (sha2-256) code with length 8 is malformed, not "short sha256".

## Canonical varints

Reject a varint that is not minimally encoded (for example `0x80 0x00` for zero). If a
value is used as a map key or hashed, two encodings of the same number break equality.

## Truncated and trailing data

- A varint that ends mid-continuation is truncated.
- Multihash must consume exactly its declared length.
- A CID must consume the whole string; trailing bytes are a second value.
- multiaddr is a concatenation of components, so a decoder must read until the end and
  reject an unknown protocol code rather than stopping.

## Prefix confusion

Multibase prefixes are one character, and several alphabets share characters. Decode
with the declared alphabet and re-encode to compare. Do not mix base58btc and base58
flickr, and do not assume a `Qm...` string is a peer id rather than a hash.

## Size limits

Codes can be large varints and protocols can carry long values. Cap the total input and
the number of multiaddr components, or a short input with many components expands into
a large structure.

## Comparing to Knolo digests

Knolo uses `sha256-<64 lowercase hex>` for roots. A multihash is binary plus a code and
length. Convert explicitly:

```
sha256-<hex>  ==  "f" + "12" + "20" + <hex>     (multibase base16 of sha2-256)
```

Never accept one where the other is expected.
