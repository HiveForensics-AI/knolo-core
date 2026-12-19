# JSON Pointer (RFC 6901) — the syntax

A JSON Pointer is a string that references one value in a JSON document. It
is either the empty string (which points at the whole document) or a
sequence of tokens that begins with a slash, such as /foo/0/bar. Each token
names an object member (by that key) or an array element (by that index,
which must be a base-10 number without leading zeros unless it is exactly
zero). Tokens are compared as strings; quoting is not used.
