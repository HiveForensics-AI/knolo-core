---
name: folder-scoped-credentials-and-script-security
description: Scope secrets to specific folders and lock down Groovy sandbox approvals.
---
# Folder-Scoped Credentials & Script Security Hygiene

## Operational Guidance
- Store deployment credentials inside RBAC-isolated Jenkins Folders instead of the Global domain and enable Agent-to-Controller access control.
- Audit In-Process Script Approvals regularly and prohibit blanket Groovy sandbox bypasses on pull-request multibranch pipelines.
