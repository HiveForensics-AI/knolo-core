# AuthZed SpiceDB Zanzibar ReBAC Schema Design, ZedToken Consistency & Caveats Knowledge Pack

Original Apache-2.0 engineering runbook covering SpiceDB relation schemas, ZedToken new-enemy protection, PostgreSQL/CockroachDB datastore tuning, and dispatch caching.

## Included Skills
- `zedtokens-and-consistency-modes` - ZedToken Consistency & Preventing the New-Enemy Problem
- `schema-validation-and-caveat-hygiene` - Declarative Schema Unit Tests & Caveat Performance Hygiene
- `datastore-gc-and-dispatch-clustering` - Datastore GC Windows & Consistent-Hash Dispatch Clustering

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5d92f55e0e6b21091e4ddb6333049c47e441273d329868d34474f3209b5c6bce`)
- Verified `stateRoot`: `sha256-0046a0744d2823e51e8d2a38dc0e78d2ff0f8b4ad045808f7732879b0a14f146`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/spicedb-zanzibar-rebac-zedtokens-pack/build.mjs
node examples/spicedb-zanzibar-rebac-zedtokens-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
