# Subresource Integrity (SRI, W3C) — the integrity attribute

SRI lets a page pin the exact bytes of a fetched script or stylesheet. The
integrity attribute holds one or more hash-source values, each formatted as
algorithm-base64value, such as sha384- plus the base64 of the SHA-384 digest.
The supported algorithms are sha256, sha384, and sha512; sha384 is recommended
because it balances size and collision resistance. When an element carries
integrity, the browser fetches the resource, computes the digest itself, and
runs the resource only if a digest matches. A mismatch blocks the resource and
raises a security error.
