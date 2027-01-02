---
name: terraform-moved-import-refactoring
description: Refactoring module addresses safely with moved/removed/import blocks and prevent_destroy/create_before_destroy rules.
---

# Terraform Declarative moved/import Blocks & Lifecycle Safeguards

## Zero-Recreation Refactoring
- Prefer declarative moved {} and removed { lifecycle { destroy = false } } blocks over ad-hoc CLI terraform state mv/rm commands so state migrations are code-reviewed, repeatable across environments, and audit-logged.
- Attach lifecycle { prevent_destroy = true } to stateful databases, KMS keys, and root buckets, and use create_before_destroy = true on TLS certs and load-balancer target groups.
