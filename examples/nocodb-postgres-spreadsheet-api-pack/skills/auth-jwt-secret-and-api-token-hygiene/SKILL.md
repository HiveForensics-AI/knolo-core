---
name: auth-jwt-secret-and-api-token-hygiene
description: Pin NC_AUTH_JWT_SECRET, enforce SSO/role scoping, and rotate NocoDB xc-token API credentials cleanly.
---
# Pinned JWT Secrets, Workspace RBAC & Scoped API Tokens

## Operational Guidance
- Set a strong immutable NC_AUTH_JWT_SECRET in a secrets manager (preventing random key regeneration on container restart) and enforce granular Workspace/Base roles (Viewer, Commenter, Editor, Creator) rather than making every user an Owner.
- Audit NocoDB Shared Views regularly (enabling password protection and hiding sensitive email/PII columns) so public view links never leak internal customer records.
