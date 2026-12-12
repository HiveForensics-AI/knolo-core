# Subresource Integrity — CORS, multiple hashes, and limits

A cross-origin resource with integrity must be served with CORS so the
browser can read and hash the body; a cross-origin fetch that lacks a valid
Access-Control-Allow-Origin header fails even if the bytes match. An element
may list several hash-sources for different algorithms; the resource passes
when any one matches, which supports migration without breaking older
browsers. SRI pins bytes, not intent: it stops a tampered or substituted file,
but it does not tell you the file is safe or well-written, and it does not
cover dynamically imported modules that omit the attribute. Integrity values
must be regenerated whenever the file legitimately changes.
