---
name: declarative-resource-and-derived-roles
description: Model context-aware RBAC/ABAC cleanly with Cerbos resource policies, derived roles, and CEL conditions.
---
# Cerbos Resource Policies, Derived Roles & CEL Hygiene

## Operational Guidance
- Express ownership and contextual conditions (for example owner, department_manager, draft_editor) in reusable Cerbos derived_roles YAML files so resource policies stay declarative, DRY, and free of duplicated CEL expressions.
- Use scoped policies (scope: acme.eu) for B2B tenant overrides rather than branching tenant IDs inside global CEL conditions, keeping evaluation deterministic and easy to audit.
