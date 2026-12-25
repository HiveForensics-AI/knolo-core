---
name: s3-presigned-urls-public-block
description: Enforcing Block Public Access, aws:SecureTransport deny policies, and short-TTL content-constrained presigned uploads.
---

# S3 Block Public Access, Scoped Presigned URLs & TLS-Only Bucket Policies

## Access & Transport Hardening
- Enable account-wide S3 Block Public Access, enforce `BucketOwnerEnforced` (ACLs disabled), and attach an explicit `Deny` statement whenever `aws:SecureTransport` is `false`.
- Keep presigned upload/download URLs short-lived (minutes), bind `Content-Type` and `Content-Length` bounds via POST policies, and never serve user-uploaded HTML/SVG directly from an application cookie origin.
