# CBOR limits and parser safety

A CBOR decoder is an attack surface: the input is bytes from an untrusted peer, and
the head fields let a small message describe a huge structure. This note is an original
summary of RFC 8949 section 5 ("CBOR in streaming applications") and the security
considerations in section 8.

## Resource exhaustion

- **Length before allocation.** A 9-byte head can claim a 4 GiB text string. Check a
  claimed length against the remaining input before reserving memory.
- **Nesting depth.** Each array or map head can open a nested item. A few kilobytes of
  0x9f bytes can nest thousands of levels and overflow a recursive parser. Enforce a
  maximum depth.
- **Item count.** Indefinite-length arrays have no declared size. Count items as they
  are read and stop at a limit, or a 1 MiB input expands into millions of items.
- **Map pair count.** The same applies to maps, and a duplicate key policy must be
  decided before the map is large.

## Indefinite lengths

Indefinite-length strings, arrays, and maps are legal but are not allowed in
deterministic encoding. A streaming consumer should still accept them where the
specification allows, while a verifier that compares bytes should reject them.

## Duplicate keys and last-wins

If a decoder keeps the last duplicate map key, an attacker can hide a value from a
checker that scans the raw bytes but not from the application that decodes it. Both
should see the same map.

## Tags

Unknown tags must not change how the following item is parsed; a decoder that treats a
tag as a type override can be confused. Validate a tag's expected content type only
for tags the application understands.

## Floats and NaN

NaN is a legal float. A map key or a digest over a NaN needs a fixed bit pattern,
because NaN is not equal to itself and different NaN payloads encode differently.

## Practical checklist

1. Bound total input size.
2. Bound nesting depth and item count.
3. Reject trailing bytes.
4. Reject invalid UTF-8 in text strings.
5. Reject duplicate keys where the value is signed or hashed.
6. Re-encode and compare bytes when a digest is the trust anchor.
