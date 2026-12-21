# CBOR data model (RFC 8949)

CBOR (Concise Binary Object Representation) is a data format whose design goals are
a small code size, a small message size, and extensibility without version negotiation.
This note is an original summary of RFC 8949 sections 3.1 to 3.4. It is not the RFC text.

## The item

Every encoded value is one *data item*, preceded by a *head*: an initial byte that
holds a major type (3 bits) and an additional information value (5 bits). The major
type selects the family; the additional information says whether a count is inline
(0 to 23) or follows in 1, 2, 4, or 8 bytes, or is reserved for indefinite length
(31).

## Major types

| Type | Meaning |
| --- | --- |
| 0 | Unsigned integer |
| 1 | Negative integer, encoded as `-1 - n` |
| 2 | Byte string |
| 3 | Text string (UTF-8) |
| 4 | Array of items |
| 5 | Map of key/value pairs |
| 6 | Tagged item (a number plus one item) |
| 7 | Simple values and floats |

## Strings, arrays, and maps

A string, array, or map is either definite length (the head carries the item count or
byte count) or indefinite length (the head carries 31, the content follows, and a
"break" stop code 0xff ends it). Text strings must be valid UTF-8. Map keys need not be
strings and need not be unique on the wire, although an application may reject
duplicates.

## Tags and simple values

A tag is a number attached to exactly one following item. IANA maintains a tag registry
(tag 0 is a date/time string, tag 2/3 are bignums, tags 21/22 are base64url/base64
encodings). Simple values 0 to 19 and 32 to 255 are available for application use;
20 to 23 are false, true, null, and undefined. Simple value 24 introduces one following
byte.

## Well-formedness

A decoder must reject a truncated item, trailing bytes after the top-level item,
invalid UTF-8 in a text string, and a reserved additional information value. A decoder
must also bound lengths before allocating: a head that claims a 4 GiB string is not a
reason to allocate 4 GiB.
