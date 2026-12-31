---
name: sql-editor-rbac-and-dynamic-pii-masking
description: Restrict ad-hoc production SQL Editor access with row limits, approval-gated queries, and dynamic PII masking.
---
# Least-Privilege SQL Editor & Dynamic Data Masking

## Operational Guidance
- Apply Bytebase Semantic Types and Dynamic Data Masking rules to email, phone, and national ID columns so engineers debugging production incidents see masked values unless granted time-boxed unmasking.
- Enforce query result row caps, read-only default roles, and complete SQL query audit logging shipped to external SIEM storage.
