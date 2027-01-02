---
name: webpack-treeshaking-and-bundle-budgets
description: Keep Webpack production bundles lean by marking pure packages sideEffects:false, tuning splitChunks, and enforcing CI asset budgets.
---
# Tree Shaking & Bundle-Size Budgets

## Bundle Governance
- Declare `"sideEffects": false` (or an explicit array like `["*.css"]`) in internal library `package.json` files and avoid barrel-file `export *` re-exports that pull unused heavy icons or locales.
- Enforce `performance: { hints: 'error', maxEntrypointSize, maxAssetSize }` or CI `webpack-bundle-analyzer` diff checks to block accidental polyfill or moment.js regressions.
- Cap `splitChunks.maxInitialRequests` and `minSize` so HTTP/2 pages do not fragment into dozens of tiny waterfall chunks.
