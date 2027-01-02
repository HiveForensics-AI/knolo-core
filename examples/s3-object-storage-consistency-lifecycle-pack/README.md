# S3 Conditional Writes, Multipart Abort Lifecycles & Encryption Hygiene Knowledge Pack

Apache-2.0 object-storage engineering pack for S3 If-None-Match conditional writes, incomplete multipart upload cleanup, versioning/Object Lock, and presigned URL safety.

## Included Skills
- `s3-conditional-writes-checksums` - S3 ConditionalPutIfNoneMatch, End-to-End SHA-256 Checksums & Partition Scaling
- `s3-multipart-lifecycle-versioning` - S3 AbortIncompleteMultipartUpload Lifecycle, Versioning & Object Lock
- `s3-presigned-urls-public-block` - S3 Block Public Access, Scoped Presigned URLs & TLS-Only Bucket Policies

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 98f20dc21033ec980635e4696139b823185c2b35fada4576279c94f6d0203e07`)
- Verified `stateRoot`: `sha256-badf7e5c2a2cbac1b936c69c12edb0b909f42f8168776d14682591c157416120`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/s3-object-storage-consistency-lifecycle-pack/build.mjs
node examples/s3-object-storage-consistency-lifecycle-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
