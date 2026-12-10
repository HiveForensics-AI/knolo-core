# UTF-8 (RFC 3629) — the encoding rules

UTF-8 encodes a code point in one to four bytes. A 1-byte sequence carries
U+0000 to U+007F (0xxxxxxx). A 2-byte sequence carries U+0080 to U+07FF
(110xxxxx 10xxxxxx). A 3-byte sequence carries U+0800 to U+FFFF
(1110xxxx 10xxxxxx 10xxxxxx). A 4-byte sequence carries U+10000 to U+10FFFF
(11110xxx 10xxxxxx 10xxxxxx 10xxxxxx). Every continuation byte has the form
10xxxxxx. The leading byte's high bits give the sequence length, so a
decoder never needs to look past the first byte to know how many follow.
