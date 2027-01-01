---
name: vrl-parsing-and-disk-buffers
description: Route logs and metrics reliably even when downstream SIEMs suffer outages.
---
# VRL Safe Transforms & Disk-Backed Sink Buffers

## Operational Guidance
- Write Vector Remap Language (VRL) transforms with unit tests (vector test) and fallible error handling so malformed JSON lines route to a dead-letter sink instead of dropping silently.
- Configure disk buffers (buffer.type = disk, when_full = block or drop_newest) with end-to-end acknowledgements on critical audit pipelines.
