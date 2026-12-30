---
name: declarative-oas-apis-and-policies
description: Manage Tyk APIs and access policies declaratively via OpenAPI (Tyk OAS) and Tyk Operator GitOps CRDs.
---
# Declarative Tyk OAS Definitions & GitOps Security Policies

## Operational Guidance
- Author Tyk API configurations as version-controlled Tyk OAS definitions (or Tyk Operator CRDs on Kubernetes) rather than manual runtime edits so staging and production gateway routes stay auditable and identical.
- Bind API keys and JWT claims to named Tyk Security Policies defining per-second rate limits, monthly quotas, and explicit allowed_urls path/method allowlists rather than granting global wildcard access.
