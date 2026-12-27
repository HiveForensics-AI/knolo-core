# Cloudflare R2 Presigned Uploads, Custom Domain Caching & CORS/Lifecycle Rules Knowledge Pack

Zero-egress object storage engineering for Cloudflare R2 S3-compatible presigned uploads, custom-domain CDN caching, least-privilege API tokens, and multipart cleanup.

## Included Skills
- `r2-presigned-uploads-and-size-bounds` - Direct-to-R2 Presigned PUT URLs, Content-Type/Length Signing & CORS Hygiene
- `r2-custom-domains-vs-r2dev-caching` - Production Custom Domains Over r2.dev, Cache-Control Headers & Private Signed Reads
- `r2-lifecycle-multipart-and-sippy` - AbortIncompleteMultipartUpload Lifecycle, Retention Rules & Zero-Downtime Sippy Migration

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 05dfd9a77a4b54f61b4eab84de8d7e5fcae6d0e9eaaae7eef96a49c66d387cc1`)
- Verified `stateRoot`: `sha256-5610f66bf069cb0b86b6c497595c0fd63d76d4a2948588ddccef93780862d2c7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/cloudflare-r2-zero-egress-presigned-pack/build.mjs
node examples/cloudflare-r2-zero-egress-presigned-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
