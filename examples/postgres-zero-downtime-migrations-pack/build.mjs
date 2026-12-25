// Rebuild the PostgreSQL Zero-Downtime Migrations pack and regenerate every
// file in verification/: the pinned V5 image, the export report, full and
// redacted receipt bundles, their verify and cite output, and tamper checks.
// Usage: node examples/postgres-zero-downtime-migrations-pack/build.mjs
// KNOLO_REPO_ROOT overrides the knolo-core checkout (default: ../..).
// KNOLO_PACK_PUBLISHER overrides the temporary publisher home.
import { buildAll, verificationDir } from './pack-lib.mjs';

const result = await buildAll({ outDir: verificationDir });

console.log(
  `\n${JSON.stringify(
    {
      ok: true,
      sha256: result.pin.sha256,
      stateRoot: result.pin.stateRoot,
      receiptId: result.receiptId,
      out: 'verification/',
    },
    null,
    2
  )}`
);
