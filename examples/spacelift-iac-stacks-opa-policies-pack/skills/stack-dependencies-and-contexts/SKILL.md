---
name: stack-dependencies-and-contexts
description: Organize Spacelift stacks with explicit Stack Dependencies and shared Contexts for clean multi-account IaC.
---
# Spacelift Stack Dependency Graphs & Shared Context Hygiene

## Operational Guidance
- Use Spacelift Stack Dependencies to pass outputs explicitly from foundational network/IAM stacks into downstream application stacks so upstream changes trigger ordered downstream plans automatically.
- Share common environment variables and read-only helper scripts via Spacelift Contexts scoped by Space RBAC while keeping production cloud credentials bound strictly to short-lived OIDC roles.
