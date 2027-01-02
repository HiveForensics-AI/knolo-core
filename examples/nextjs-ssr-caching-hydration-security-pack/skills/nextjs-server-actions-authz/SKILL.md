---
name: nextjs-server-actions-authz
description: Treating every Server Action as a public HTTP endpoint with ServerActionAuthGuard, Zod validation, and DTO projection.
---

# Next.js ServerActionAuthGuard, Input Validation & Data Access Layer

## Public Endpoint Security Model
- Treat every `'use server'` Server Action as an unauthenticated public POST endpoint: enforce ServerActionAuthGuard (session authentication + resource ownership authorization + Zod schema validation) inside every action and Data Access Layer function, never relying solely on middleware or hidden UI buttons.
- Never pass raw ORM/database models across the Server-to-Client Component boundary; serialize explicit minimal DTOs and mark server-only secrets modules with `import 'server-only'`.
