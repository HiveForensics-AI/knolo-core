# AWS CloudFront Origin Access Control (OAC), Cache Key Hygiene & Invalidations Knowledge Pack

Edge CDN engineering for AWS CloudFront S3 Origin Access Control, minimal cache keys, Origin Shield hit-ratio tuning, and versioned asset caching.

## Included Skills
- `cloudfront-oac-and-private-origins` - Origin Access Control (OAC) for Private S3 & Custom Origin Secret Headers
- `cloudfront-cache-key-and-origin-shield` - Minimal Cache Policies, Query/Cookie Allowlists & Origin Shield Tuning
- `cloudfront-versioned-assets-and-functions` - Content-Hashed Immutable Assets, Avoiding Wildcard Invalidations & CloudFront Functions

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 37692860b11a6e2cbbfc2e702d290fe863884e047e7badd8be75d843311f2c46`)
- Verified `stateRoot`: `sha256-fc00da30e4ed8eefc2c9102f003d084001d7bfc7b9d47b31d6687670d9d798d4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-cloudfront-oac-cache-key-pack/build.mjs
node examples/aws-cloudfront-oac-cache-key-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
