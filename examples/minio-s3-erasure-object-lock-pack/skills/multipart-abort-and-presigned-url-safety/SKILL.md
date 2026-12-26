# Multipart Upload Cleanup & Presigned URL Security

## Preventing Silent Storage Leaks
- Aborted or crashed S3 multipart uploads leave orphaned parts billed/consuming disk indefinitely. Attach a bucket lifecycle rule with `AbortIncompleteMultipartUpload` (`DaysAfterInitiation: 1`–`7`) on every upload bucket.
- Keep S3 Presigned URLs short-lived (minutes, not days), bind `Content-Type` and `Content-Length` / SHA-256 checksums (`x-amz-checksum-sha256`) into signed headers, and never embed long-lived static root credentials inside client containers.\n