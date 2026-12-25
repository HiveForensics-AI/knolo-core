---
name: s3-conditional-writes-checksums
description: Preventing silent overwrites with ConditionalPutIfNoneMatch / If-Match ETag checks and SHA-256 integrity headers.
---

# S3 ConditionalPutIfNoneMatch, End-to-End SHA-256 Checksums & Partition Scaling

## Atomic & Verified Object Writes
- Use S3 ConditionalPutIfNoneMatch (`If-None-Match: *`) for create-once immutable artifacts/locks and `If-Match: <etag>` for optimistic compare-and-swap metadata updates without external coordinator races.
- Send explicit `ChecksumAlgorithm: SHA256` (or `CRC32C`) headers on PutObject/UploadPart so bit flips are caught end-to-end before commit.
