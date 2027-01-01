---
name: pinned-hugo-extended-and-ci-checks
description: Eliminate formatting regressions and broken links before pushing to CDN.
---
# Pinned Hugo Extended Version & Strict CI Quality Gates

## Operational Guidance
- Pin exact HUGO_VERSION (Extended edition) in CI and build with hugo --gc --minify --panicOnWarning so deprecated template calls fail PRs immediately.
- Run htmltest or lychee link checkers on the generated public/ folder before atomic rsync/S3/Cloudflare Pages deployment.
