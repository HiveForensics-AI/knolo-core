# Percent-encoding (RFC 3986) — normalization and double-encoding

Normalization of a URI does these steps. Percent-encode any character that
is not allowed. Uppercase the hex digits. Decode any percent-encoded
unreserved character back to the literal character. Do not decode a
percent-encoded reserved character, because that would change the URI's
structure. Non-ASCII text is first encoded to UTF-8 bytes, then each byte is
percent-encoded. Decoding twice causes double-decoding bugs, where %2541
becomes %41 and then A, so a decoder must percent-decode exactly once and only
at the layer that owns the encoding.
