# VersityGW High-Throughput POSIX-to-S3 Gateway, Multi-Tenant IAM & Presigned URL Security Knowledge Pack

Original Apache-2.0 engineering runbook covering VersityGW POSIX/xattr metadata handling, Vault/LDAP IAM backends, multipart upload tuning, and TLS reverse-proxy hardening.

## Included Skills
- `posix-xattr-and-filesystem-integrity` - POSIX Filesystem Xattr Support & Metadata Consistency
- `iam-backends-and-bucket-policies` - Multi-Tenant IAM Backends & Least-Privilege S3 Bucket Policies
- `multipart-streaming-and-proxy-tuning` - Streaming Multipart Throughput & Reverse-Proxy Guardrails

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 811921efef751a011a189417ddb587b560c769f6e4301f1994019b30179b377f`)
- Verified `stateRoot`: `sha256-bb78aedba094a6a5445dc3d94b6673c58cdb15ad271d6c9fc65d5e3561af0d64`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/versitygw-posix-s3-gateway-iam-pack/build.mjs
node examples/versitygw-posix-s3-gateway-iam-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
