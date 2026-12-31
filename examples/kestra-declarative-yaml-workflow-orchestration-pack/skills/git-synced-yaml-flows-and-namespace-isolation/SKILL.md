---
name: git-synced-yaml-flows-and-namespace-isolation
description: Manage Kestra YAML flows in Git with io.kestra.plugin.git.SyncFlows and strict namespace isolation.
---
# GitOps Flow Sync, Namespace Isolation & Schema Validation

## Operational Guidance
- Store all Kestra flows in Git and validate them with kestra flow validate in pull requests before syncing to production namespaces via io.kestra.plugin.git.SyncFlows.
- Organize flows by team and environment namespaces (prod.data, prod.billing) with scoped namespace variables and external Vault/AWS Secrets Manager lookups instead of inline credentials.
