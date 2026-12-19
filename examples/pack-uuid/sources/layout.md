# UUID (RFC 9562) — layout, version and variant fields

A UUID is 128 bits, written as 32 hex digits in five groups:
8-4-4-4-12. Two fields are packed into the bits. The version is the high
nibble of the third group (the 13th hex digit), values 1 through 8. The
variant is the high bits of the fourth group (the 17th hex digit): the
format used by RFC 9562 has the two most significant bits set to 1 and 0,
so that digit is 8, 9, a, or b. A version outside 1-8, or a variant outside
10xx, is not an RFC 9562 UUID.
