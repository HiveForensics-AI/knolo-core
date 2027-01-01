---
name: asset-fingerprinting-and-sri-integrity
description: Serve tamper-evident CSS/JS bundles with 1-year immutable CDN caching.
---
# Hugo Pipes Fingerprinting, Minification & SRI Hashes

## Operational Guidance
- Pipeline Sass/JS assets through resources.Get | minify | fingerprint sha256 and emit integrity={{ .Data.Integrity }} attributes on script/link tags.
- Configure edge/CDN headers with Cache-Control: public, max-age=31536000, immutable for fingerprinted assets and short max-age/must-revalidate for HTML documents.
