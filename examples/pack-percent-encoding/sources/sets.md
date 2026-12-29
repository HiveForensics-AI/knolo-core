# Percent-encoding (RFC 3986) — unreserved and reserved sets

Percent-encoding writes a byte as a percent sign and two hex digits, such as
%20 for space. A URI's unreserved set is A-Z, a-z, 0-9, hyphen, period,
underscore, and tilde; these characters never need encoding and must not be
encoded when normalizing. The reserved set is the gen-delims (: / ? # [ ] @)
and the sub-delims (! $ & ' ( ) * + , ; =). A reserved character is encoded
only when it would otherwise be read as a delimiter, not as data. Uppercase
hex digits are canonical; lowercase should be normalized to uppercase.
