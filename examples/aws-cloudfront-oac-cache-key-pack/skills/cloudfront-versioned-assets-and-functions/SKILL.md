---
name: cloudfront-versioned-assets-and-functions
description: Cut CloudFront invalidation churn and edge compute latency using content-hashed immutable URLs and lightweight CloudFront Functions.
---
# Immutable Assets & Edge Compute Choice

## Release & Edge Patterns
- Serve JS/CSS/image bundles with content hashes (`/assets/app.a1b2c3d4.js`) and `Cache-Control: public, max-age=31536000, immutable`, reserving `CreateInvalidation` only for root `index.html` or manifest files.
- Use **CloudFront Functions** (sub-millisecond, cheap) for URL rewrites, security headers (`HSTS`, `CSP`), and JWT checks instead of heavier Lambda@Edge unless network I/O or full body access is required.
- Attach `ResponseHeadersPolicy` for consistent security headers across static and dynamic behaviors.
