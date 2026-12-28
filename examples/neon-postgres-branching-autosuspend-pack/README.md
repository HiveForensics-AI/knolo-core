# Neon Serverless Postgres Ephemeral PR Branches, Scale-to-Zero Cold Starts & Pooler Mode Knowledge Pack

Serverless PostgreSQL engineering on Neon covering compute autosuspend tradeoffs, PgBouncer pooler vs direct endpoints, copy-on-write CI PR branches, and PITR restores.

## Included Skills
- `neon-autosuspend-and-autoscaling-cu` - Disabling Scale-to-Zero on Latency-Sensitive Prod, Min/Max CU Sizing & Cold-Start Hygiene
- `neon-pooler-vs-direct-and-migrations` - PgBouncer -pooler Endpoint for Runtime vs Direct Endpoint for Migrations & Serverless Drivers
- `neon-ephemeral-branches-and-pitr` - Copy-on-Write PR Preview Branches, Branch TTL Cleanup & Instant Branch-Based PITR

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: bb3dfed049cdc7c22540b4d461892e1dbace99a999b443265818434d89b4eb79`)
- Verified `stateRoot`: `sha256-686f9a3956909a7da4a34bd11aa2f1a2306f0f1eb51cea562a3d6b68153eac3d`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/neon-postgres-branching-autosuspend-pack/build.mjs
node examples/neon-postgres-branching-autosuspend-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
