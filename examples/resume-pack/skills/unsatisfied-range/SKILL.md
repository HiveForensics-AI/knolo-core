---
name: unsatisfied-range
description: Recover when the requested offset is already at or beyond the end.
---

# Does 416 Range Not Satisfiable mean the download finished?

Check for `Content-Range: bytes */800`. The number after the slash is
the representation length. The response body may be an error page. Never
append that body to the saved image.

If the local file also has 800 bytes, the final write may have succeeded
before the client recorded completion. Verify the saved file against the
trusted pin. Reuse it only on a match. Equal sizes can hide a corrupt byte.

If the local length differs, the server omitted the length, or verification
fails, discard the resume attempt and fetch a fresh copy of the pinned
edition. Repeating the same out-of-bounds request cannot repair the file.
