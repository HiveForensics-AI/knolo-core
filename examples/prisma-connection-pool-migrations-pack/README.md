# Prisma Serverless Connection Pooling, Expand-Contract Migrations & N+1 Prevention Knowledge Pack

TypeScript/Node.js database patterns for PrismaClient singletons, serverless PgBouncer pooling, migrate deploy safety, and query performance.

## Included Skills
- `prisma-client-singleton-and-pooling` - Single PrismaClient Instance, Serverless connection_limit & PgBouncer Mode
- `prisma-migrate-deploy-and-drift` - prisma migrate deploy in CI, Banning db push in Prod & Shadow DB Safety
- `prisma-select-projection-and-batching` - Explicit select Projections, Preventing N+1 Loops & Cursor Pagination

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: b6f727d8cd6ea114af9e950b3d07ede7e308298d7557066ae7e3317607c4ef58`)
- Verified `stateRoot`: `sha256-3ecd846be225e39d6e38ff5cf21fa1bbee417623850e753f5397bd3116c167f8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/prisma-connection-pool-migrations-pack/build.mjs
node examples/prisma-connection-pool-migrations-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
