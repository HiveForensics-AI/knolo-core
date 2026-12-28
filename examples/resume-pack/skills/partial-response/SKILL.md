---
name: partial-response
description: Check the starting offset, validator and length before appending a 206 response.
---

# Can I append a 206 Partial Content response?

A downloader saved 300 bytes of a pinned 800-byte image. Its last byte is
number 299. Request `Range: bytes=300-` with the original strong ETag in
`If-Range`. Use `Accept-Encoding: identity` from the first request onward.
Keep the URL, validator and pin with the partial file.

For a single unencoded response, expect `Content-Range: bytes 300-799/800`.
The end is inclusive, so the body must contain 799 - 300 + 1 = 500 bytes.
A truncated suffix of 499 bytes leaves a hole. Starting at 299 repeats one
byte. Discard either response. Also reject a changed validator, multipart
body or unexpected content coding. Ranges refer to the representation bytes,
which can differ from the bytes a client automatically decompresses.

Stage the assembled bytes separately. Check the complete image against the
publisher's trusted SHA-256 pin before replacing the local copy. A matching
range cannot detect damage in the first 300 bytes.
