# Base64 (RFC 4648) — the encoding and padding

Base64 encodes every three bytes (24 bits) as four characters from a
64-symbol alphabet. Each character carries six bits. When the input length
is not a multiple of three, the final group is padded with the equals sign:
one input byte leaves three significant characters and one equals sign; two
input bytes leave two characters and two equals signs. There is no padding
when the input length is a multiple of three. The standard alphabet uses
A-Z, a-z, 0-9, plus and slash.
