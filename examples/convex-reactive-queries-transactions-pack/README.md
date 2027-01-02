# Convex OCC Transactions, Reactive Indexes & Action Isolation Knowledge Pack

Original Apache-2.0 engineering runbook covering Convex optimistic concurrency control (OCC) conflict reduction, index-backed reactive queries, action-to-mutation separation, and auth guards.

## Included Skills
- `occ-conflict-avoidance-and-indexes` - Convex OCC Write Contention, Indexes & Bounded Subscriptions
- `actions-vs-mutations-and-scheduling` - Action External I/O Separation & ctx.scheduler Transactional Handoff
- `argument-validators-and-authz` - Convex v.* Argument Validators, Internal Functions & Row-Level Auth

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 46384491a1b4ac88d468c82cad969c84a1cc4b5a5d024ef10112c6ef2d317117`)
- Verified `stateRoot`: `sha256-e7f9fea351c5ccd4ed58af81cfdc35e350d8d17e86fbec8fda35e070de3e7591`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/convex-reactive-queries-transactions-pack/build.mjs
node examples/convex-reactive-queries-transactions-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
