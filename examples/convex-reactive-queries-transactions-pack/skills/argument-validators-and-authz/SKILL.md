---
name: argument-validators-and-authz
description: Enforce strict v.* schema validation and server-side ctx.auth.getUserIdentity checks on every public function.
---
# Convex v.* Argument Validators, Internal Functions & Row-Level Auth

## Zero-Trust Function Boundaries
- Declare strict `args: { ... }` validators using `v.*` on every public `query`, `mutation`, and `action`, and move privileged helpers into `internalQuery` / `internalMutation` so clients cannot invoke them directly.
- Always derive the acting user from `await ctx.auth.getUserIdentity()` and verify document ownership before patching or deleting rows.
