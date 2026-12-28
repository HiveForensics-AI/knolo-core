# PostGraphile PostgreSQL RLS, JWT Claims & Query Complexity Governance Knowledge Pack

Original Apache-2.0 engineering runbook covering PostGraphile transaction-local `SET LOCAL` RLS sessions, PgBouncer compatibility, smart-tag schema exposure, and GraphQL depth/cost limits.

## Included Skills
- `rls-transaction-local-settings` - PostGraphile SET LOCAL RLS Policies & Role Switching
- `smart-tags-and-index-enforcement` - Schema Exposure Smart Tags, Omit Sensitive Columns & FK Indexes
- `persisted-operations-and-statement-timeout` - Persisted Operations, Depth Limits & Statement Timeouts

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 0e5fd3da26e6d874f33510f5e988d8d6021d05d281581fe4dc20a9d0f404e8e2`)
- Verified `stateRoot`: `sha256-2d29f184334b07398afcfbcb686c9e2494c5c5fea5bc69f47ab536e23d6ea96f`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/postgraphile-rls-connection-pooling-pack/build.mjs
node examples/postgraphile-rls-connection-pooling-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
