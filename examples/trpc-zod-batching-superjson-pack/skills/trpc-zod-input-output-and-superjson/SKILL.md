---
name: trpc-zod-input-output-and-superjson
description: Guard tRPC payloads against over-exposure and serialization mismatches with explicit .input()/.output() Zod schemas and matched SuperJSON transformers.
---
# Schema Boundaries & Transformer Hygiene

## Contract Safety
- Define explicit `.input(z.object(...).strict())` on every mutation and add `.output(...)` schemas on sensitive procedures so newly added DB columns (like internal flags or secrets) are never accidentally serialized to the frontend.
- When using `superjson` (to preserve `Date`, `Map`, `Set`, `BigInt`), configure the exact same transformer identically on both server `initTRPC.create({ transformer: superjson })` and client links.
- Export only `export type AppRouter = typeof appRouter` to frontend packages (`import type`) so server runtime code and secrets never enter client bundles.
