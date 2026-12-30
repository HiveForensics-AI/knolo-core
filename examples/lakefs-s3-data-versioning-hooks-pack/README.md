# lakeFS S3-Compatible Data Versioning, Pre-Merge Quality Hooks & Garbage Collection Knowledge Pack

Original Apache-2.0 engineering runbook covering lakeFS zero-copy S3 branching, Lua/webhook pre-merge validation hooks, PostgreSQL/DynamoDB KV stores, and GC rules.

## Included Skills
- `zero-copy-branching-and-pre-merge-hooks` - Zero-Copy S3 Branching & Automated Pre-Merge Quality Hooks
- `gc-retention-rules-and-s3-lifecycle` - Branch-Aware lakeFS GC Rules & S3 Lifecycle Coordination
- `kv-store-ha-and-rbac-scoping` - Stateless lakeFS HA Deployment & Repository RBAC Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e15a25e13dbefb4c0fb40747cdce90b39b105da68c3a410c6f45abcc5c5d2511`)
- Verified `stateRoot`: `sha256-4fa7f380f4e67ea69a33e460ba245f00a89615ad787e3f1a35e7f52ec00c7eca`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/lakefs-s3-data-versioning-hooks-pack/build.mjs
node examples/lakefs-s3-data-versioning-hooks-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
