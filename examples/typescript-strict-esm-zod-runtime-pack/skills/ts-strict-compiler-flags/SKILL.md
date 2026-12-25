---
name: ts-strict-compiler-flags
description: Eliminating silent undefined dereferences with strict, UncheckedIndexedAccess, and noImplicitOverride in tsconfig.
---

# TypeScript strict, UncheckedIndexedAccess & exactOptionalPropertyTypes

## Compile-Time Soundness
- Enable `strict: true`, `noUncheckedIndexedAccess: true` (UncheckedIndexedAccess), `noImplicitOverride: true`, and `exactOptionalPropertyTypes: true` so array/dictionary lookups force explicit `undefined` handling instead of crashing at runtime.
- Prefer `unknown` over `any` at external boundaries and use exhaustive `never` checks in discriminated-union switches so adding a variant fails compilation until every handler covers it.
