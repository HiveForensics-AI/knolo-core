---
name: ts-esm-nodenext-package-exports
description: Configuring moduleResolution NodeNext, explicit .js relative imports, and clean package.json exports maps.
---

# TypeScript NodeNext ESM Resolution, Package Exports Map & Tree-Shaking

## Clean Package Publishing
- Use `module: NodeNext` and `moduleResolution: NodeNext` with explicit `.js` extensions on relative imports for Node ESM packages, and declare `exports` with `types` listed *first* inside each conditional export entry.
- Verify published tarballs with `npm pack --dry-run` and `attw` / `publint` before releasing.
