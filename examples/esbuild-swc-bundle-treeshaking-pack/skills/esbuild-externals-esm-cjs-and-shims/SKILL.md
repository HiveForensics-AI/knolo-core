---
name: esbuild-externals-esm-cjs-and-shims
description: Avoid broken native addons and ESM/CJS interop bugs in esbuild bundles using packages:'external', explicit platform targets, and clean package.json exports.
---
# Bundling, Externals & ESM/CJS Interop

## Packaging Hygiene
- For Node.js services, set `platform: 'node'` and mark native `.node` addons (or all dependencies via `packages: 'external'`) as external so `esbuild` never tries to inline C++ bindings or break dynamic `require()` calls.
- For published npm libraries emitting dual ESM/CJS, configure explicit `package.json` `exports` (`import` -> `.mjs`, `require` -> `.cjs`, `types` first) and validate with `publint` or `arethetypeswrong`.
- Set `mainFields: ['module', 'main']` and `conditions` deliberately so bundlers pick pure ESM builds for tree shaking.
