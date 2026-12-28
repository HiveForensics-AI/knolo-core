---
name: full-response
description: Handle a server returning the entire image after a range request.
---

# Why did a resume request return 200 OK?

A server can ignore Range. A stale If-Range validator can also lead to a
full response when the resource has changed. A weak ETag (one starting with
`W/`) cannot be used in If-Range. Start a fresh download if the original
strong tag is unavailable in this workflow.

Treat the complete response as a replacement candidate. Appending all 800
bytes after a saved 300-byte prefix creates a 1,100-byte file. Start at
offset zero in a new file instead. Keep the original pin and check it before
switching files. If the new edition differs, ask the publisher for the
pinned edition or get approval to update the pin. A new ETag alone cannot
authorize the update.
