# Base64 (RFC 4648) — variants and uses

The URL and filename safe variant replaces plus and slash with hyphen and
underscore, and often omits padding; it is used inside URLs and JSON where
plus and slash are unsafe. Base64 does not encrypt and does not compress: it
makes data about 33 percent larger, so it is not a size optimization. A
decoder must reject characters outside its alphabet and reject a length that
cannot result from valid padding. Non-canonical encodings, where padding bits
are not zero, should be rejected so that a given byte string has one encoded
form.
