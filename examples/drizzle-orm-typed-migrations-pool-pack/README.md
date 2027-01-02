# Drizzle ORM Prepared Statements, Strict Migration Journals & Transaction Isolation Knowledge Pack

TypeScript SQL engineering for Drizzle ORM prepared statements, drizzle-kit migration journals, typed transactions, and connection pool lifecycle management.

## Included Skills
- `drizzle-migrations-journal-and-push-rules` - Committed drizzle-kit SQL Migrations, meta/_journal.json & Prod Push Bans
- `drizzle-prepared-statements-and-sql-safety` - Prepared Statement Reuse, Parameterized sql`` Tags & Explicit Column Selection
- `drizzle-transactions-and-pool-cleanup` - Threaded tx Handles, Isolation Levels & Underlying Driver Pool Tuning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 6dfa0dc415a5ecb7eb61937ea0ee87901ea37264149f17d31baf467465cd4e05`)
- Verified `stateRoot`: `sha256-d087408cee8489b0ffc3c87730a894d7c3c37407f35f51f82b0268885d51ce4c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/drizzle-orm-typed-migrations-pool-pack/build.mjs
node examples/drizzle-orm-typed-migrations-pool-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
