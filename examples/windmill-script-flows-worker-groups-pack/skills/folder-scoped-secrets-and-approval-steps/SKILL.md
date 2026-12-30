---
name: folder-scoped-secrets-and-approval-steps
description: Restrict Windmill variables and resources via folder permissions and gate destructive flows with human approval steps.
---
# Folder-Scoped Secrets & Suspend/Approval Flow Gates

## Operational Guidance
- Store credentials as Windmill Resources/Variables inside permissioned folders (f/prod_billing/...) rather than global workspace scope, granting read rights only to the specific service folders that need them.
- Insert Windmill suspend / approval steps with bounded resume timeouts before irreversible operations (payouts, schema drops, production deploys) and verify approval payloads cryptographically via signed resume URLs.
