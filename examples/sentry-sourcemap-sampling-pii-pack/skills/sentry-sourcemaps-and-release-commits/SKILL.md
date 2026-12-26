---
name: sentry-sourcemaps-and-release-commits
description: Guarantee readable production stack traces in Sentry without leaking source maps publicly by using Debug IDs and hidden-source-map builds.
---
# Sentry Source Maps & Release Traceability

## Release Pipeline Rules
- Build production frontend bundles with `hidden-source-map` (no public `//# sourceMappingURL` served on CDN) and upload maps via `@sentry/vite-plugin` or `sentry-cli sourcemaps inject && upload` using **Debug IDs** so `sentry` matches minified frames reliably across CDN paths.
- Delete `.map` files from the deployed container/CDN artifact immediately after uploading to Sentry so proprietary source code is never publicly exposed.
- Run `sentry-cli releases set-commits --auto` and `deploys new` in CI so suspect commits and regression alerts map directly to the offending PR.
