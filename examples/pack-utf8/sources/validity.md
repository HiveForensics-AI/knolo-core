# UTF-8 (RFC 3629) — validity and rejection rules

A UTF-8 decoder must reject overlong encodings, where a code point is encoded
in more bytes than its shortest form needs. It must reject surrogate code
points U+D800 to U+DFFF, which are not valid scalar values. It must reject
code points above U+10FFFF. A truncated sequence or a byte that is not a
valid leading byte or continuation byte is an error, and a decoder should
replace it rather than silently skip bytes. Because UTF-8 is byte-oriented
and self-synchronizing, ASCII text is already valid UTF-8 and needs no
conversion.
