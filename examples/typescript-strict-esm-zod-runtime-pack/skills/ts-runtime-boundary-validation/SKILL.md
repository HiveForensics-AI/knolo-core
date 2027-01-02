---
name: ts-runtime-boundary-validation
description: Validating JSON/HTTP/env payloads at runtime with Zod/TypeBox and avoiding prototype-chain lookups on untrusted keys.
---

# TypeScript Runtime Boundary Parsing, Own-Property Checks & Prototype Guards

## Closing the Type-Erasure Gap
- TypeScript types vanish at runtime: validate every JSON.parse, HTTP body, IPC message, and environment variable with a runtime schema (Zod/Valibot/TypeBox) instead of `as MyType` casts.
- Store user-keyed lookup tables in `Map` or `Object.create(null)` (and read untrusted objects via `Object.hasOwn`) so keys like `__proto__`, `constructor`, or `toString` never resolve inherited `Object.prototype` properties.
