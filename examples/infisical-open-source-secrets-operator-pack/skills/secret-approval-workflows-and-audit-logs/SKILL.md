---
name: secret-approval-workflows-and-audit-logs
description: Enable Infisical production change-approval policies, PITR version rollbacks, and centralized SIEM audit streams.
---
# Production Secret Approvals, Versioning & SIEM Audit Streams

## Operational Guidance
- Turn on Infisical Secret Approval Policies on production environments so edits to database URLs, Stripe keys, or signing secrets require peer approval before becoming live.
- Stream Infisical audit logs (secret reads, exports, identity token exchanges) to your SIEM and back up the PostgreSQL + encryption key material (ENCRYPTION_KEY / AUTH_SECRET) securely in separate KMS escrow.
