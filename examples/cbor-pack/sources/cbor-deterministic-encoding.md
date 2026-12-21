# Deterministic CBOR encoding

Two encoders can produce different bytes for the same value (an integer written in
8 bytes instead of 1, an indefinite-length array, map keys in insertion order). A
*deterministic* encoding fixes those choices so a digest over the bytes identifies the
value. This note is an original summary of RFC 8949 section 4.2. It is not the RFC text.

## Preferred serialization

The "preferred serialization" rules are:

- Integers use the shortest head that fits. 23 is one byte; 24 needs two.
- Floats use the shortest form that preserves the value exactly: a float that is
  exactly representable as half precision is encoded as half, then single, then double.
  NaN is encoded as the half-precision quiet NaN `0xf97e00`.
- Lengths are definite. Indefinite-length items are not allowed.

## Deterministic map key order

For the core deterministic encoding, map keys are sorted by the bytewise
lexicographic order of their *encoded* form (RFC 8949 section 4.2.1). Because the
encoded form starts with the head, this orders keys first by major type and then by
the encoded content. A shorter key can therefore sort before a longer one even when
its text would sort after: the encoded bytes decide, not the decoded value.

Some ecosystems (for example CTAP2) use a different rule: sort by length first, then
bytewise. A consumer must know which rule a producer used, because the two disagree
for keys of different lengths.

## Duplicate keys

Deterministic encoding forbids duplicate map keys. A decoder that silently keeps the
last duplicate turns two different byte strings into the same value, so a digest check
and a semantic check can disagree about what was signed.

## Why it matters here

Knolo roots are digests over canonical CBOR. If a producer emits a non-canonical
integer width, a re-encoded value will not match the root even though it decodes to the
same value. That is why readers re-encode and compare bytes rather than trusting a
decoded object.
