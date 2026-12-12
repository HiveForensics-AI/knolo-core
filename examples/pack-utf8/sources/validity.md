# UTF-8 (RFC 3629) — validity and rejection rules

Use the first byte to select a row in the encoding table, then check every
byte in that row. The lower bounds after E0 and F0 prevent overlong
encodings. The upper bound after ED excludes U+D800–U+DFFF, and the upper
bound after F4 caps the range at U+10FFFF. A continuation byte at the
start of a sequence is an error. So is a sequence cut short at end of input.

The caller can choose how to handle an error. A browser TextDecoder with
fatal mode enabled reports the error by throwing. Its default replacement
mode emits U+FFFD for each malformed subpart and continues. Given the
bytes E2 82 41, replacement mode produces U+FFFD followed by "A". The
final byte starts a valid ASCII character. When reading chunks from a
stream, wait for more bytes before treating a trailing prefix as truncated.

Sources: [RFC 3629, section 3](https://www.rfc-editor.org/rfc/rfc3629#section-3)
and the [WHATWG UTF-8 decoder](https://encoding.spec.whatwg.org/#utf-8-decoder).
