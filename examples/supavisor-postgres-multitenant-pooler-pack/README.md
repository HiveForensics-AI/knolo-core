# Supavisor Cloud-Native PostgreSQL Connection Pooler, Transaction Mode & Multi-Tenant Routing Knowledge Pack

Original Apache-2.0 engineering runbook covering Supavisor BEAM cluster pooling, transaction vs session mode prepared statements, and tenant-level pool sizing guardrails.

## Included Skills
- `transaction-vs-session-pool-routing` - Transaction-Mode Pooling & Migration Session Separation
- `tenant-pool-sizing-and-queue-timeouts` - Per-Tenant Pool Sizing & Connection-Storm Guardrails
- `tls-auth-query-and-beam-cluster-metrics` - End-to-End TLS/SCRAM Hygiene & Pool Queue Observability

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 170e36a7442b5bbcf39cd5557cecac95ae484a384677097882f7fe34f36632ed`)
- Verified `stateRoot`: `sha256-003e851c6a29eca1f453820ba73709838a60fb7a4e914ecfcf97f0515e40134a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/supavisor-postgres-multitenant-pooler-pack/build.mjs
node examples/supavisor-postgres-multitenant-pooler-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
