---
name: esbuild-swc-typecheck-and-isolated-modules
description: Prevent subtle runtime crashes when transpiling TypeScript with esbuild or SWC by enabling isolatedModules, verbatimModuleSyntax, and parallel tsc --noEmit.
---
# esbuild & SWC TypeScript Transpilation Safety

## Type-Safety Contracts
- Remember that `esbuild` and SWC strip types per file without running the TypeScript type checker—always run `tsc --noEmit` in parallel in CI to catch type errors.
- Enable `"isolatedModules": true` and `"verbatimModuleSyntax": true` in `tsconfig.json` so type-only imports use `import type` explicitly and `const enum` / namespace merging incompatibilities fail at typecheck time.
- Align `target` (e.g. `es2022`) and `useDefineForClassFields` identically between `tsconfig.json`, `esbuild`, and `.swcrc` so class field initialization order never diverges between dev and tests.
