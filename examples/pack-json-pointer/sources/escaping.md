# JSON Pointer (RFC 6901) — escaping and the dash token

Two characters are escaped inside a token. A tilde becomes the two
characters tilde-0, and a slash becomes tilde-1. To escape, replace tilde
first, then slash, so a literal tilde-one in a key correctly becomes
tilde-0-1. When indexing arrays and object members, the token dash ("-")
refers to the element after the last existing array element. It is only
meaningful for adding a value with JSON Patch; it never refers to an existing
value for a read.
