# Payload CMS TypeScript Headless Backend, Drizzle/Postgres Migrations, Access Control & Local API Hygiene Knowledge Pack

Original Apache-2.0 engineering runbook covering Payload CMS explicit access functions, overrideAccess safety, PostgreSQL migration generation, and S3 media storage.

## Included Skills
- `access-control-and-override-access-safety` - Payload Access Control & Local API overrideAccess Discipline
- `postgres-drizzle-migrations-and-hooks` - Versioned Postgres Migrations & Transaction-Safe Hooks
- `s3-storage-and-query-depth-bounds` - S3 Media Plugins & Relationship Population Depth Caps

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: fac8ed5e27fee13ae86d08a19e3be0f58672dd7f8c91091def2793ee6621e3e8`)
- Verified `stateRoot`: `sha256-e09191ef59c128a2299414f2f3a6cb38615e8cf5bc22b3759bd61f390bb90fe5`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/payloadcms-typescript-postgres-hooks-pack/build.mjs
node examples/payloadcms-typescript-postgres-hooks-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
