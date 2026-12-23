# MinIO & S3 Erasure Coding, Object Lock & Multipart Safety Pack

An original Apache-2.0 Knowledge Pack for storage and SRE agents auditing MinIO erasure sets, WORM Object Lock compliance, multipart upload garbage collection, and KMS encryption hygiene.

All notes were authored from scratch under Apache-2.0 with zero private data,
zero secrets, and zero hosted dependencies.

## Pin

| Field   | Value |
| ------- | ----- |
| Scope   | `skills` |
| SHA-256 | `ec28bbbca0a2f080e33415b47c7067dfda1f45b6c0ffa7cd83ce07dd186cf02a` |
| State   | `sha256-73b398411973ab7cf713b12f1c348c70e6c577d85fccbf63b38700b86c9ca5cb` |
| Bundle  | `sha256-f2b9b6927b50d2d012a6d69ca34ad62e0914f3ce7a42d9ed22e9617471e0d23e` |
| License | Apache-2.0 |

## Contents

| Skill | Summary |
| ----- | ------- |
| `erasure-coding-parity-and-quorum` | Practical rules & verification checklist |
| `object-lock-worm-and-versioning` | Practical rules & verification checklist |
| `multipart-abort-and-presigned-url-safety` | Practical rules & verification checklist |

## Rebuild and verify locally

```bash
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/box
node examples/minio-s3-erasure-object-lock-pack/build.mjs
node examples/minio-s3-erasure-object-lock-pack/verify.mjs
```
