---
name: sentry-pii-scrubbing-and-data-safety
description: Keep tokens, passwords, and personal data out of Sentry events via sendDefaultPii: false, beforeSend/beforeBreadcrumb redaction, and Relay rules.
---
# PII Scrubbing & Credential Redaction

## Privacy Controls
- Keep `sendDefaultPii: false` across SDKs and strip `Authorization`, `Cookie`, `Set-Cookie`, `X-Api-Key`, and credit-card/SSN patterns in both SDK `beforeSend`/`beforeBreadcrumb` hooks and Sentry Server-Side Data Scrubbing rules.
- Never attach raw SQL queries with literal user inputs or full HTTP request bodies on auth/payment routes to Sentry breadcrumbs or `extra` context.
- Use hashed or opaque internal user IDs (`setUser({ id: user.opaqueId })`) rather than email addresses or phone numbers when GDPR/compliance minimization applies.
