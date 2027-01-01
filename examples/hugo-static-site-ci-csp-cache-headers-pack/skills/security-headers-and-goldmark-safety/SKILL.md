---
name: security-headers-and-goldmark-safety
description: Keep Markdown rendering safe from raw XSS injection and lock down browser policies.
---
# Goldmark HTML Safety & Static Edge Security Headers

## Operational Guidance
- Keep markup.goldmark.renderer.unsafe set to false unless every contributor is trusted and reviewed, using audited shortcodes instead of raw HTML.
- Ship strict Content-Security-Policy, X-Content-Type-Options: nosniff, and Permissions-Policy headers via _headers or CDN transform rules.
