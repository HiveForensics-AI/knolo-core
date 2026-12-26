# esbuild & SWC Fast Bundling, ESM/CJS Interop, Source Maps & Side-Effect Tree Shaking Knowledge Pack

Modern JavaScript/TypeScript build engineering for esbuild and SWC transpilation, isolatedModules type safety, dual ESM/CJS packaging, and clean tree shaking.

## Included Skills
- `esbuild-swc-typecheck-and-isolated-modules` - Decoupled tsc --noEmit, isolatedModules/verbatimModuleSyntax & Decorator Parity
- `esbuild-externals-esm-cjs-and-shims` - Node External Packages, Dual ESM/CJS Exports & Avoiding Dynamic require() Traps
- `esbuild-treeshaking-metafile-and-sourcemaps` - Metafile Bundle Analysis, Pure Annotations & External/Linked Source Maps

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4e2881e969b3a70fbe42b4d9a748d446f39fb4d116fa9189aae9187d9d9f2bbf`)
- Verified `stateRoot`: `sha256-e41727845ca80be6c1ac43b7e3222b212575ec1ddad4f136124c865b9e8a91ff`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/esbuild-swc-bundle-treeshaking-pack/build.mjs
node examples/esbuild-swc-bundle-treeshaking-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
